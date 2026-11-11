export function EditorSkeleton() {
  return (
    <div className="max-w-5xl mx-auto w-full animate-pulse">
      <div className='relative mb-4 h-8 w-1/3 rounded bg-linear-to-r from-gray-200 to-gray-100 overflow-hidden shadow-sm' />
      <div className='relative mt-4 h-10 rounded-lg bg-linear-to-r from-gray-200 to-gray-100 overflow-hidden shadow-sm' />
      <div className='size relative mt-4 h-96 rounded-lg bg-linear-to-r from-gray-200 to-gray-100 overflow-hidden shadow-sm' />
    </div>
  );
}

export function ListSkeleton() {
    return (
        <div className="max-w-5xl mx-auto w-full animate-pulse">
            <div className="flex justify-between">
                <div className='mb-4 h-8 w-1/3 rounded bg-linear-to-r from-gray-200 to-gray-100 relative overflow-hidden shadow-sm'/>
                <div className='mb-4 h-8 w-1/5 rounded bg-linear-to-r from-gray-200 to-gray-100 relative overflow-hidden shadow-sm'/>
            </div>
            <div className="h-5 w-1/5 rounded bg-linear-to-r from-gray-200 to-gray-100 mb-4" />
            <div className='mt-4 relative overflow-hidden rounded-lg bg-linear-to-r from-gray-200 to-gray-100 p-2 h-48 shadow-sm'/>
        </div>
    )
}