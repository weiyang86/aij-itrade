export type DocumentWriteRecovery = Readonly<{ kind: "create" | "update" | "delete"; id?: string; code?: string; checked: boolean }>;
export type DocumentWriteRecoveryBinding = Readonly<{
  isCurrent(): boolean;
  read(owner: string): DocumentWriteRecovery | null;
  write(owner: string, recovery: DocumentWriteRecovery | null): boolean;
  release(): void;
}>;
export type DocumentWriteRecoveryContinuity = Readonly<{ claim(): DocumentWriteRecoveryBinding }>;
export function createDocumentWriteRecoveryContinuity(): DocumentWriteRecoveryContinuity;
export function documentWriteRecoveryContinuity(): DocumentWriteRecoveryContinuity | undefined;
