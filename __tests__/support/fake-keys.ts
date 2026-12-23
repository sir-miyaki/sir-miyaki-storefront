// Obviously fake Paystack keys for tests, built when the tests run so that no
// key-shaped text sits in the repository (secret scanners can't tell a fake
// from a real one). Each is the prefix, sixteen zeros and a name.
export function fakeKey(kind: "sk" | "pk", mode: "test" | "live", name: string): string {
  return [kind, mode, "0".repeat(16) + name].join("_");
}
