import { runs } from "../actions/guarded";

export const GET = () => new Response(String(runs.count));
