import { cookies } from "next/headers";
import { BUILD, COOKIE, getState } from "@/lib/db";
import { Hub } from "./hub";

export const dynamic = "force-dynamic";

export default async function Page() {
  const token = (await cookies()).get(COOKIE)?.value;
  return <Hub build={BUILD} initialState={await getState(token)} />;
}
