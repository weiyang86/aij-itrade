/** JSON projection returned by ClientFilesService.list (B5 base 04ffa363). */
export type FileRow = {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  status: "active" | "missing" | "corrupt";
  createdAt: string;
};

export type FilePage = { items: FileRow[]; total: number; page: number; pageSize: number };

/** The host owns credentials, response envelopes and the existing SDK transport. */
export type PersonalFilesApi = {
  list(query: { page: number; pageSize: number }): Promise<FilePage>;
  upload(file: File): Promise<FileRow>;
  download(id: string): Promise<Blob>;
};

export type PersonalFilesPanelProps = {
  /** Change for every authenticated account/project/session scope change. Never a credential. */
  contextKey: string;
  currentUserLabel: string;
  api: PersonalFilesApi;
  onUnauthorized?: () => void;
};
