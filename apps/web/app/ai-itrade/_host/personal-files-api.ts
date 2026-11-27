import type { ClientBinaryResponse } from "@aij/sdk";
import { clientApi } from "../../components/client-api.mjs";
import type { FileRow, PersonalFilesApi } from "../_components/personal-files";

// Reuse the single SDK cookie/envelope/bounded binary owner. No second session.
export const personalFilesApi: PersonalFilesApi = {
  list: ({ page, pageSize }) => clientApi(`/client/files?page=${page}&pageSize=${pageSize}`),
  upload: (file: File) => {
    const body = new FormData(); body.append("file", file);
    return clientApi<FileRow>("/client/files", { method: "POST", body });
  },
  download: async (id: string) => {
    const result = await clientApi<ClientBinaryResponse>(`/client/files/${encodeURIComponent(id)}`, { responseKind: "binary", maxResponseBytes: 5 * 1024 * 1024 });
    return new Blob([new Uint8Array(result.bytes)], { type: result.headers.get("content-type") ?? "application/octet-stream" });
  }
};
