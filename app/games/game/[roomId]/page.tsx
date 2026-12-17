import { redirect } from "next/navigation";
// Ludo rooms are removed; old deep links land on the new game hub.
export default function LegacyLudoRoomPage() { redirect("/games"); }
