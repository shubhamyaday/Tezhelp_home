// POST /functions/v1/read-label  { home_id, storage_path }
// Manager's audit app uploads a photo of an appliance rating plate to the "labels"
// bucket, then calls this to pre-fill the asset form. The manager confirms before saving.
import { admin, caller, HttpError, json, readJson, requireManagerOf, serve } from '../_shared/core.ts';
import { claudeJson } from '../_shared/integrations.ts';

interface Label {
  category: string | null;
  brand: string | null;
  model: string | null;
  serial: string | null;
  capacity: string | null;
  manufactured_on: string | null; // YYYY-MM-DD (day 01 if only month known)
  star_rating: string | null;
  confidence: 'high' | 'medium' | 'low';
  notes: string | null;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const CATEGORIES = 'ac, geyser, ro, fridge, washing_machine, chimney, microwave, tv, inverter, dishwasher, water_pump, other';

serve(async (req) => {
  const { home_id, storage_path } = await readJson<{ home_id: string; storage_path: string }>(req);
  if (!home_id || !storage_path) throw new HttpError(400, 'home_id_and_storage_path_required');
  if (!storage_path.startsWith(`${home_id}/`)) throw new HttpError(400, 'path_must_be_in_home_folder');
  const me = await caller(req);
  await requireManagerOf(me.db, home_id);

  const { data: file, error } = await admin().storage.from('labels').download(storage_path);
  if (error || !file) throw new HttpError(404, 'photo_not_found');
  if (file.size > 5_000_000) throw new HttpError(413, 'photo_too_large');
  const media = file.type === 'image/png' ? 'image/png' : 'image/jpeg';

  const label = await claudeJson<Label>(
    `You read appliance rating plates and stickers for an Indian home-maintenance company.
Return ONE JSON object: {"category" (one of: ${CATEGORIES}),"brand","model","serial","capacity","manufactured_on","star_rating","confidence":"high|medium|low","notes"}.
Use null for anything not clearly readable. Never guess serial numbers. Dates as YYYY-MM-DD.`,
    [
      { type: 'image', source: { type: 'base64', media_type: media, data: toBase64(new Uint8Array(await file.arrayBuffer())) } },
      { type: 'text', text: 'Read this label.' },
    ],
    600,
  );

  return json({ storage_path, label });
});
