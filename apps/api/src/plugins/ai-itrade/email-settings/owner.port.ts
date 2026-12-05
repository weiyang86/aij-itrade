import type { AdminRequest } from "../../../auth/auth.types";
import type { EmailSettingsSnapshot, SaveEmailSettings } from "./contract";

export abstract class EmailSettingsOwner {
  abstract read(request: AdminRequest): Promise<EmailSettingsSnapshot>;
  abstract save(request: AdminRequest, input: SaveEmailSettings): Promise<EmailSettingsSnapshot>;
}
