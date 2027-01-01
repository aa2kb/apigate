import type { User } from "../../../db/schema";
import type { UserSchema } from "../../schemas";

/** Select the public profile fields of a user. */
export const userDto = (user: User): ReturnType<typeof UserSchema.parse> => ({
  id: user.id,
  email: user.email,
  firstName: user.firstName,
  lastName: user.lastName,
  imageUrl: user.imageUrl,
});
