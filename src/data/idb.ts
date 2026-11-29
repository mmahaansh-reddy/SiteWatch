"use client";

/**
 * Tiny IndexedDB wrapper for the offline outbox (records + photo blobs).
 * Falls back to memory when IndexedDB isn't available (some private modes).
 */
const DB_NAME = "sitewatch-offline";
const STORE = "outbox";

let dbPromise: Promise<IDBDatabase> | null = null;
const memory = new Map<string, unknown>();

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open IndexedDB"));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(db.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
      }),
  );
}

export async function idbPut<T extends { id: string }>(value: T): Promise<void> {
  try {
    await tx("readwrite", (s) => s.put(value));
  } catch {
    memory.set(value.id, value);
  }
}

export async function idbDelete(id: string): Promise<void> {
  try {
    await tx("readwrite", (s) => s.delete(id));
  } catch {
    memory.delete(id);
  }
}

export async function idbAll<T>(): Promise<T[]> {
  try {
    return (await tx("readonly", (s) => s.getAll() as IDBRequest<T[]>)) ?? [];
  } catch {
    return [...memory.values()] as T[];
  }
}
