export type ClientAccountStatusMember = Readonly<{
  id: string;
  nickname: string;
  status: string;
  emailVerified: boolean;
}>;

export type ClientAccountStatusSubmission = {
  memberId: string;
  target: "active" | "disabled";
  currentPassword: string;
};

export type ClientAccountStatusResult = Readonly<{
  memberId: string;
  status: "active" | "disabled";
  changed: boolean;
  revokedSessions: number;
}>;

export type ClientAccountStatusControlsProps = {
  member: ClientAccountStatusMember;
  canManage: boolean;
  /** Must reject on failed permission, reauthentication, transport or server responses. */
  onSubmit: (input: ClientAccountStatusSubmission) => Promise<ClientAccountStatusResult>;
  onCompleted?: (result: ClientAccountStatusResult) => void | Promise<void>;
};
