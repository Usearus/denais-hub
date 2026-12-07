import { getItems } from "@/lib/items";
import { Hub } from "./hub";

export const dynamic = "force-dynamic";

export default function Page() {
  return <Hub initialItems={getItems()} />;
}
