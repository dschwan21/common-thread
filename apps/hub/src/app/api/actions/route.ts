import { NextResponse } from "next/server";
import {
  InputError,
  NotFoundError,
  addStep,
  createHole,
  createHub,
  deleteHole,
  deleteHub,
  deleteStep,
  moveHole,
  moveStep,
  updateHole,
  updateHub,
  updateStep,
} from "@/lib/ops";
import { mutate } from "@/lib/store";
import type { HoleInput, HubInput, StepInput } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * One endpoint for every change, so the client code stays small:
 *   POST /api/actions  { "action": "addStep", "holeId": "...", "step": {...}, "index": 2 }
 * Answers { ok: true, result } or { ok: false, error, field }.
 */
type Action =
  | { action: "createHub"; hub: HubInput }
  | { action: "updateHub"; hubId: string; hub: Partial<HubInput> }
  | { action: "deleteHub"; hubId: string }
  | { action: "createHole"; hubId: string; hole: HoleInput }
  | { action: "updateHole"; holeId: string; hole: Partial<HoleInput> }
  | { action: "deleteHole"; holeId: string }
  | { action: "moveHole"; holeId: string; to: number }
  | { action: "addStep"; holeId: string; step: StepInput; index?: number }
  | { action: "updateStep"; holeId: string; stepId: string; step: StepInput }
  | { action: "deleteStep"; holeId: string; stepId: string }
  | { action: "moveStep"; holeId: string; stepId: string; to: number };

export async function POST(req: Request) {
  let body: Action;
  try {
    body = (await req.json()) as Action;
  } catch {
    return NextResponse.json({ ok: false, error: "Body must be JSON" }, { status: 400 });
  }
  try {
    const result = await mutate((store) => {
      switch (body.action) {
        case "createHub":
          return createHub(store, body.hub ?? { name: "" });
        case "updateHub":
          return updateHub(store, body.hubId, body.hub ?? {});
        case "deleteHub":
          deleteHub(store, body.hubId);
          return null;
        case "createHole":
          return createHole(store, body.hubId, body.hole ?? { title: "" });
        case "updateHole":
          return updateHole(store, body.holeId, body.hole ?? {});
        case "deleteHole":
          deleteHole(store, body.holeId);
          return null;
        case "moveHole":
          return moveHole(store, body.holeId, Number(body.to));
        case "addStep":
          return addStep(store, body.holeId, body.step, body.index === undefined ? undefined : Number(body.index));
        case "updateStep":
          return updateStep(store, body.holeId, body.stepId, body.step);
        case "deleteStep":
          deleteStep(store, body.holeId, body.stepId);
          return null;
        case "moveStep":
          return moveStep(store, body.holeId, body.stepId, Number(body.to));
        default:
          throw new InputError("Unknown action");
      }
    });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    if (err instanceof InputError) {
      return NextResponse.json({ ok: false, error: err.message, field: err.field }, { status: 400 });
    }
    if (err instanceof NotFoundError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 404 });
    }
    console.error(err);
    return NextResponse.json({ ok: false, error: "Something went wrong saving that" }, { status: 500 });
  }
}
