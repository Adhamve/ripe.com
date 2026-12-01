import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { APP_NAME } from "./brand";
import { ac, caller, manager, owner, rep } from "./permissions";

export const auth = betterAuth({
  appName: APP_NAME,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  plugins: [
    organization({
      ac,
      roles: { owner, manager, rep, caller },
      creatorRole: "owner",
      invitationExpiresIn: 60 * 60 * 24 * 7,
      schema: {
        organization: {
          additionalFields: {
            plan: { type: "string", required: true, defaultValue: "individual", input: true },
          },
        },
      },
      // No email provider yet: the members page shows a copyable invite link instead.
      async sendInvitationEmail({ id, email }) {
        console.info(`[invite] ${email}: ${process.env.BETTER_AUTH_URL}/invite/${id}`);
      },
    }),
    nextCookies(), // must stay last
  ],
});

export type Session = typeof auth.$Infer.Session;
