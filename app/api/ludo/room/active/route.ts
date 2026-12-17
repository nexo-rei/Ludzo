import { NextResponse } from "next/server";

/**
 * Ludo has been removed from Ludzo (replaced by single-player games).
 * Historical match/wallet data is preserved in the database; these
 * endpoints intentionally return 410 Gone.
 */
const gone = () =>
  NextResponse.json(
    { success: false, error: "Ludo has been removed. Play the new single-player games instead." },
    { status: 410 }
  );

export const GET = gone;
export const POST = gone;
export const PUT = gone;
export const PATCH = gone;
export const DELETE = gone;
