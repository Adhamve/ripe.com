import { organizationClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { ac, caller, manager, owner, rep } from "./permissions";

export const authClient = createAuthClient({
  plugins: [organizationClient({ ac, roles: { owner, manager, rep, caller } })],
});
