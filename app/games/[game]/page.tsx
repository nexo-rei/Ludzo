"use client";
import { use } from "react";
import { notFound } from "next/navigation";
import GameScreen from "@/components/games/GameScreen";
import { isGameKey } from "@/lib/games";

export default function GamePage({ params }: { params: Promise<{ game: string }> }) {
  const { game } = use(params);
  if (!isGameKey(game)) notFound();
  return <GameScreen gameKey={game} />;
}
