import type { TeamDomain } from "../../../db/schema";
import type { CustomDomainSchema } from "../../schemas-domains";

/** Select hostname, verification and status fields for a custom domain. */
export const customDomainDto = (
  domain: TeamDomain,
): ReturnType<typeof CustomDomainSchema.parse> => ({
  id: domain.id,
  hostname: domain.hostname,
  status: domain.status,
  sslStatus: domain.sslStatus,
  errors: domain.errors ?? [],
  isPrimary: domain.isPrimary,
  createdAt: domain.createdAt,
  checkedAt: domain.checkedAt,
});
