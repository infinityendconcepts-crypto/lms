import { redirect } from "next/navigation";

export const metadata = { title: "People · Platform admin" };

export default function PeoplePage() {
  redirect("/admin/team");
}
