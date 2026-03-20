"use client";

import { useSyncExternalStore } from "react";

import type { LiveStatusSnapshot } from "@/lib/types";

type StoreListener = () => void;

const storeListeners = new Set<StoreListener>();

let eventSource: EventSource | null = null;
let latestSnapshot: LiveStatusSnapshot | null = null;

function emitStoreChange() {
  storeListeners.forEach((listener) => listener());
}

function closeEventSourceIfIdle() {
  if (storeListeners.size > 0 || !eventSource) return;
  eventSource.close();
  eventSource = null;
}

function ensureEventSource() {
  if (eventSource || typeof window === "undefined" || storeListeners.size === 0) return;

  eventSource = new EventSource("/api/live-status/stream");
  eventSource.addEventListener("snapshot", (event) => {
    latestSnapshot = JSON.parse((event as MessageEvent<string>).data) as LiveStatusSnapshot;
    emitStoreChange();
  });
  eventSource.onerror = () => {
    if (eventSource?.readyState === EventSource.CLOSED) {
      eventSource = null;
      ensureEventSource();
    }
  };
}

function subscribe(listener: StoreListener) {
  storeListeners.add(listener);
  ensureEventSource();

  return () => {
    storeListeners.delete(listener);
    closeEventSourceIfIdle();
  };
}

function getSnapshot() {
  return latestSnapshot;
}

export function useLiveStatusSnapshot() {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}
