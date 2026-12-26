import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, validAppSession } from "./auth";
import { readState } from "./runtime-store";
export async function adminPageState() {
  if (!(await validAppSession((await cookies()).get(COOKIE)?.value))) redirect("/login");
  return readState();
}
