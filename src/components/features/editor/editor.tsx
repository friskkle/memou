"use client"

import { useState, useEffect, useCallback } from 'react'
import { useEditor, EditorContent, type Editor } from '@tiptap/react'
import StarterKit from "@tiptap/starter-kit"
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import Image from '@tiptap/extension-image'
import FileHandler from '@tiptap/extension-file-handler'
import { SlashCommandsExtension } from './commands-list'
import SlashMenu from '@/src/components/features/editor/commands-menu'
import { MenuPosition, CommandRange } from '@/src/components/features/editor/types'
import { MenuBar } from './menu-bar'
import styles from './EditorStyles.module.css'
import { usePartyKitProvider } from '@/src/hooks/usePartyKitProvider'
import * as Y from 'yjs'
import YProvider from 'y-partyserver/provider'
import { EditorSkeleton } from "../../elements/skeletons"

export const editorProps = {
  attributes: {
    class: `${styles.tiptap} min-h-96 p-8 focus:outline-none`
  }
} as const

/** Uploads an image file to S3 via /api/images and inserts its URL into the editor. */
async function uploadAndInsertImage(editor: Editor, file: File, pos: number) {
  const formData = new FormData()
  formData.append('file', file)

  try {
    const res = await fetch('/api/images', {
      method: 'POST',
      body: formData,
    })

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}))
      throw new Error(errorData.error || 'Failed to upload image')
    }

    const { url } = (await res.json()) as { url: string }

    editor
      .chain()
      .insertContentAt(pos, {
        type: 'image',
        attrs: {
          src: url,
        },
      })
      .focus()
      .run()
  } catch (error) {
    console.error('Image upload failed:', error)
  }
}


// --- Collaborative Title (synced via Yjs shared text) ---
const TitleBox = ({ ydoc }: { ydoc: Y.Doc }) => {
  const [title, setTitle] = useState("")
  const yText = ydoc.getText("title")

  useEffect(() => {
    setTitle(yText.toString())
    const observer = () => {
      setTitle(yText.toString())
    }
    yText.observe(observer)
    return () => yText.unobserve(observer)
  }, [yText])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTitle = e.target.value
    setTitle(newTitle)
    ydoc.transact(() => {
      yText.delete(0, yText.length)
      yText.insert(0, newTitle)
    })
  }

  return (
    <input
      type="text"
      value={title}
      onChange={handleChange}
      placeholder="Untitled"
      size={Math.max(title.length - 1, 1)}
      className="font-serif font-bold text-3xl w-auto rounded hover:border-gray-400 border-transparent border-solid border-2 p-1 transition-all duration-200"
    />
  )
}

// --- Collaborative TipTap Editor (synced via Yjs + PartyKit) ---
const CollaborativeTiptapEditor = ({ provider, ydoc, userName, userColor }: {
  provider: YProvider
  ydoc: Y.Doc
  userName: string
  userColor: string
}) => {
  const [showSlashMenu, setShowSlashMenu] = useState<boolean>(false)
  const [menuPosition, setMenuPosition] = useState<MenuPosition>({ x: 0, y: 0 })
  const [slashRange, setSlashRange] = useState<CommandRange | null>(null)

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // @ts-expect-error tiptap types are not updated yet
        history: false, // Disable history for collaboration
        bulletList: {
          HTMLAttributes: {
            class: 'list-disc'
          }
        },
        orderedList: {
          HTMLAttributes: {
            class: 'list-decimal'
          }
        }
      }),
      TaskList.configure({
        HTMLAttributes: {
          class: 'task-list',
        },
      }),
      TaskItem.configure({
        nested: true,
      }),
      SlashCommandsExtension,
      Collaboration.configure({
        document: ydoc,
      }),
      CollaborationCaret.configure({
        provider,
        user: {
          name: userName,
          color: userColor,
        },
      }),
      Image.configure({
        resize: {
          enabled: true,
          alwaysPreserveAspectRatio: true,
        }
      }),
      FileHandler.configure({
        allowedMimeTypes: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'],
        consumePasteEvent: true,
        onDrop: (currentEditor, files, pos) => {
          files.forEach((file) => {
            void uploadAndInsertImage(currentEditor, file, pos)
          })
        },
        onPaste: (currentEditor, files) => {
          const pos = currentEditor.state.selection.anchor
          files.forEach((file) => {
            void uploadAndInsertImage(currentEditor, file, pos)
          })
        },
      })
    ],
    editorProps: {
      ...editorProps,
      // because of the resizing indicators, we need to explicitly declare that dragging the image should show the preview of the image only at 50% opacity
      handleDOMEvents: {
        dragstart: (_view, event) => {
          const target = event.target as HTMLElement | null
          const container = target?.closest('[data-resize-container]')
          const img = container?.querySelector('img')
          if (img && event.dataTransfer) {
            const rect = img.getBoundingClientRect()
            const previewWrapper = document.createElement('div')
            previewWrapper.style.position = 'fixed'
            previewWrapper.style.top = '-9999px'
            previewWrapper.style.left = '-9999px'
            previewWrapper.style.pointerEvents = 'none'

            const imgClone = img.cloneNode(true) as HTMLImageElement
            imgClone.style.width = `${rect.width}px`
            imgClone.style.height = `${rect.height}px`
            imgClone.style.opacity = '0.5'
            imgClone.style.display = 'block'

            previewWrapper.appendChild(imgClone)
            document.body.appendChild(previewWrapper)

            event.dataTransfer.setDragImage(
              previewWrapper,
              event.clientX - rect.left,
              event.clientY - rect.top
            )

            requestAnimationFrame(() => {
              previewWrapper.remove()
            })
          }
          return false
        },
      },
      handleKeyDown: (view, event): boolean => {
        if (event.key === '/' && view.state.selection.empty) { // summon slash menu when / is pressed and no text is present in the caret
          const { from } = view.state.selection
          const coords = view.coordsAtPos(from)

          setMenuPosition({
            x: coords.left,
            y: coords.bottom + 5
          })
          setSlashRange({ from, to: from + 1 })

          setTimeout(() => {
            setShowSlashMenu(true)
          }, 10)

          return false
        }

        if (showSlashMenu && event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') {
          if (event.key === 'Escape') {
            setShowSlashMenu(false)
            return true
          }
        }

        return false
      }
    },
    immediatelyRender: false,
    onUpdate: ({ editor }) => {
      const { selection } = editor.state
      if (slashRange && (selection.from < slashRange.from || selection.from > slashRange.to + 10)) {
        setShowSlashMenu(false)
      }
    }
  })

  const focusEditor = () => {
    if (editor && !editor.isFocused) {
      const endPos = editor.state.doc.content.size
      editor.commands.focus(endPos)
    }
  }

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent): void => {
      const target = event.target as Element
      if (showSlashMenu && !target.closest('[data-slash-menu]')) {
        setShowSlashMenu(false)
      }
    }

    document.addEventListener('click', handleClickOutside)
    return () => document.removeEventListener('click', handleClickOutside)
  }, [showSlashMenu])

  const closeSlashMenu = useCallback((): void => {
    setShowSlashMenu(false)
    setSlashRange(null)
    if (editor) {
      editor.commands.focus()
    }
  }, [editor])

  return (
    <>
      <div className="mb-2 sticky top-0 z-10 w-full">
        {editor && <MenuBar editor={editor} />}
      </div>
      <div
        className="bg-white rounded-lg shadow-xl relative"
        onClick={focusEditor}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => e.preventDefault()}
      >
        <EditorContent editor={editor} />
        <SlashMenu
          editor={editor}
          isVisible={showSlashMenu}
          position={menuPosition}
          range={slashRange}
          onClose={closeSlashMenu}
        />
      </div>
    </>
  )
}

// --- Main Collaborative Editor (entry point) ---
export const CollaborativeEditor = ({ entryId, userName }: { entryId: string, userName: string }) => {
  const { ydoc, provider, status } = usePartyKitProvider(entryId)

  // Generate a consistent color from the username
  const userColor = '#' + Math.abs(
    userName.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) * 2654435761
  ).toString(16).slice(0, 6).padStart(6, '0')

  return (
    <div>
      {provider ? (
        <>
          <div className="flex flex-col md:flex-row">
            <TitleBox ydoc={ydoc} />
            <div className="flex items-center gap-2 mt-2 mb-1 ml-2 md:ml-auto">
              <div className={`h-2 w-2 rounded-full ${
                status === 'connected' ? 'bg-green-500' : status === 'error' ? 'bg-jred' : 'bg-yellow-500 animate-pulse'
              }`} />
              <span className="text-xs text-gray-400">
                {status === 'connected' ? 'Synced' : status === 'error' ? 'Connection error' : 'Syncing...'}
              </span>
            </div>
          </div>
          <CollaborativeTiptapEditor
            provider={provider}
            ydoc={ydoc}
            userName={userName}
            userColor={userColor}
          />
        </>
      ) : (
        <EditorSkeleton />
      )}
    </div>
  )
}
