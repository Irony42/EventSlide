/**
 * One drawing shared by several tests of a file: a book is drawn once per input, then each test asserts on the result.
 * What is shared is frozen, so a test that wrote into it would fail instead of changing what the next one reads.
 */

/** Freezes objects and arrays all the way down. Bytes, functions and what a `Date`, a `Map` or a `Set` holds stay writable: tests only read them. */
export const deepFreeze = <T>(value: T): T => {
  if (typeof value !== 'object' || value === null || ArrayBuffer.isView(value) || Object.isFrozen(value)) return value
  Object.freeze(value)
  for (const held of Object.values(value)) deepFreeze(held)
  return value
}

/** `make` run once per key, on first use; every later call gets the same frozen answer (or the same failure). */
export const onceBy = <K, T>(make: (key: K) => Promise<T>): ((key: K) => Promise<T>) => {
  const made = new Map<K, Promise<T>>()
  return (key) => {
    let value = made.get(key)
    if (value === undefined) {
      value = make(key).then(deepFreeze)
      made.set(key, value)
    }
    return value
  }
}
