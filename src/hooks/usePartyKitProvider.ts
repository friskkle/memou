"use client";

import { useState, useEffect, useRef } from "react";
import YProvider from "y-partyserver/provider";
import * as Y from "yjs";

const url = process.env.NEXT_PUBLIC_PARTYSERVER_URL || "localhost:8787";

const TOKEN_REFRESH_THRESHOLD_MS = 60_000;

async function fetchAuthToken(): Promise<string> {
    const res = await fetch("/api/auth/token");
    if (!res.ok) {
        throw new Error(`Failed to fetch auth token: ${res.statusText}`);
    }
    const { token } = (await res.json()) as { token: string };
    return token;
}

export function usePartyKitProvider(roomId: string) {
    const [provider, setProvider] = useState<YProvider | null>(null);
    const [status, setStatus] = useState<'loading' | 'connected' | 'error' | 'disconnected'>('loading');
    const hasConnected = useRef(false);
    const ydocRef = useRef<Y.Doc>(new Y.Doc());
    const [ydoc] = useState<Y.Doc>(() => ydocRef.current);

    useEffect(() => {
        let mounted = true;
        let providerInstance: YProvider | null = null;
        let lastToken = "";
        let lastTokenFetchedAt = 0;
        setStatus('loading');

        const handleWakeOrOnline = () => {
            if (!providerInstance) return;
            if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
            if (!providerInstance.wsconnected && !providerInstance.wsconnecting) {
                providerInstance.connect();
            }
        };

        const connect = async () => {
            try {
                lastToken = await fetchAuthToken();
                lastTokenFetchedAt = Date.now();

                if (!mounted) return;

                providerInstance = new YProvider(
                    url,
                    roomId,
                    ydocRef.current,
                    {
                        connect: true,
                        resyncInterval: 15000,
                        params: async () => {
                            if (Date.now() - lastTokenFetchedAt > TOKEN_REFRESH_THRESHOLD_MS) {
                                try {
                                    lastToken = await fetchAuthToken();
                                    lastTokenFetchedAt = Date.now();
                                } catch (err) {
                                    console.error("Failed to refresh auth token:", err);
                                    if (mounted) setStatus('error');
                                }
                            }
                            return { token: lastToken };
                        },
                    }
                );

                providerInstance.on('sync', (connected: boolean) => {
                    if (!mounted) return;
                    if (connected) {
                        hasConnected.current = true;
                    }
                    setStatus(connected ? 'connected' : 'loading');
                });

                providerInstance.on('status', ({ status: wsStatus }: { status: string }) => {
                    if (!mounted) return;
                    if (wsStatus === 'disconnected') {
                        setStatus('loading');
                    }
                });

                providerInstance.on('connection-error', () => {
                    if (mounted) setStatus('error');
                });

                if (typeof window !== "undefined") {
                    window.addEventListener("online", handleWakeOrOnline);
                }
                if (typeof document !== "undefined") {
                    document.addEventListener("visibilitychange", handleWakeOrOnline);
                }

                setProvider(providerInstance);
            } catch (err) {
                console.error("Error connecting to PartyKit:", err);
                if (mounted) setStatus('error');
            }
        };

        connect();

        return () => {
            mounted = false;
            hasConnected.current = false;
            if (typeof window !== "undefined") {
                window.removeEventListener("online", handleWakeOrOnline);
            }
            if (typeof document !== "undefined") {
                document.removeEventListener("visibilitychange", handleWakeOrOnline);
            }
            if (providerInstance) {
                providerInstance.destroy();
            }
        };
    }, [roomId]);

    return { provider, ydoc, status }
}