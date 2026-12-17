import { currentUser } from "@/lib/auth";
import { NewMockup } from "./new-mockup";

export default async function Home() {
  const user = await currentUser();
  return <NewMockup loggedIn={!!user} />;
}
