// Three people with something in every table: mario, the administrator, anna, and gone, whose account was deleted three days ago. They have the same
// kinds of things with other names and other numbers, so what one of them reads can never be taken for what another one has.
import type pg from "pg";
import { findVersion, onlyOne, type Version } from "./catalogue.ts";

/** What each of them has more than the others: copies of every card, a card, and the first word of every name. */
const PEOPLE = [
  { name: "mario", more: 0, own: "AQ H01", word: "Blue" },
  { name: "anna", more: 1, own: "SK H01", word: "Red" },
  { name: "gone", more: 2, own: "PL 10", word: "Grey" },
];
type Person = (typeof PEOPLE)[number];

/** The password of everybody, and its hash. */
export const PASSWORD = "sample password";
const HASH = "$argon2id$v=19$m=19456,t=2,p=1$YV7O3U2PnAMUVmW7ABLvTA$DUsN4LFvdg/NRzylNAOXhMA/FQax3Y7ZWhMqciJUR/4";

export async function writePeople(owner: pg.Client) {
  await owner.query("INSERT INTO market.exchange_rate (rate_on, base, quote, rate) SELECT current_date - n, 'EUR', 'USD', round((1.1 + 0.05 * sin(n / 30.0))::numeric, 4) FROM generate_series(0, 400) n");
  for (const person of PEOPLE) await writePerson(owner, person); // the first one becomes the administrator
  await owner.query("DELETE FROM auth.session WHERE user_id = (SELECT user_id FROM portfolio.app_user WHERE username = 'gone')");
  await owner.query("UPDATE portfolio.app_user SET deleted_at = now() - interval '3 days', calendar_token = NULL WHERE username = 'gone'");
  await owner.query("ANALYZE");
}

/** Copies that came in (or left, below zero), the days since then, how, and what was paid. */
type Movement = [copies: number, days: number, kind: string, price?: number, currency?: string];

/** Answers with the id of the new person. */
export async function writePerson(owner: pg.Client, { name, more, own, word }: Person): Promise<string> {
  const add = async (text: string, values: unknown[]) => (await owner.query<{ id: string }>(text, values)).rows[0]?.id ?? null;
  const user = (await add("INSERT INTO portfolio.app_user (username) VALUES ($1) RETURNING user_id AS id", [name]))!;
  const find = async (code: string, words?: string, rarity?: string): Promise<Version> => onlyOne((await owner.query<Version>(findVersion(code, words, { rarity }))).rows, code);

  // ---------- account ----------
  await add("INSERT INTO auth.credential (user_id, password_hash) VALUES ($1, $2)", [user, HASH]);
  // The token that the browser keeps is the name.
  await add("INSERT INTO auth.session (token_hash, user_id, expires_at, browser, system) VALUES (sha256($2::text::bytea), $1, now() + interval '30 days', 'Firefox', 'macOS')", [user, name]);
  await add(
    "UPDATE portfolio.app_user SET calendar_token = gen_random_uuid(), default_condition = 'EX', ui_settings = $2 WHERE user_id = $1",
    [user, { palette: "felt", accentHue: 100 + more, "notice.magic.announced": false }]);

  // ---------- copies ----------
  const place = (what: string, kind: string) => add("INSERT INTO portfolio.place (user_id, name, kind) VALUES ($1, $2, $3) RETURNING place_id AS id", [user, `${word} ${what}`, kind]);
  const [box, binder] = [await place("box", "box"), await place("binder", "binder")];
  await place("shelf", "display");
  const batch = await add("INSERT INTO portfolio.import_batch (user_id, file_name) VALUES ($1, $2) RETURNING import_batch_id AS id", [user, `${word.toLowerCase()}.csv`]);

  const copies = async ({ variantId }: Version, lang: string, condition: string, movements: Movement[], { where = null as string | null, note = null as string | null, from = null as string | null } = {}) => {
    const holding = await add(
      `INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code, place_id, place_note, created_at) VALUES ($1, $2, $3, $4, $5, $6, now() - $7 * interval '1 day')
       RETURNING holding_id AS id`, [user, variantId, lang, condition, where, note, Math.max(...movements.map(([, days]) => days))]);
    for (const [delta, days, kind, price, currency] of movements) {
      await add(
        `INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, unit_price, currency, note, import_batch_id, created_at)
         VALUES ($1, $2, $3, current_date - $4::int, $5, $6, $7, $8, now() - $4::int * interval '1 day')`,
        [holding, delta, kind, days, price ?? null, price ? (currency ?? "EUR") : null, kind === "gift" ? `From ${word}` : null, from]);
    }
    return holding!;
  };
  const magician = await find("LOB-005", "first");
  const sephiroth = await find("fin 115", "foil");
  const [island, ash] = [await find("fin 300"), await find("RA05-EN057", "first", "Secret Rare")];
  const magicians = await copies(magician, "it", "NM", [[2 + more, 300, "purchase", 30], [2, 100, "pack"], [-1, 20, "sale"]], { where: box, note: "row 1" });
  await copies(magician, "en", "EX", [[1, 80, "gift"]]);
  const zard = await copies(await find("MEW 006"), "it", "NM", [[2 + more, 40, "pack"]], { where: binder });
  const special = await copies(await find("MEW 199"), "it", "MT", [[1, 85, "purchase", 180, "USD"]]);
  const sephiroths = await copies(sephiroth, "en", "NM", [[1 + more, 60, "trade"]]);
  const islands = await copies(island, "en", "NM", [[5 + more, 200, "purchase", 0.1]], { where: box });
  await copies(await find("BS 58", "first red-cheeks"), "en", "GD", [[1, 150, "purchase", 90]], { from: batch });
  const ashes = await copies(ash, "it", "NM", [[2 + more, 0, "pack"]]);
  await copies(await find("NECH-EN099"), "en", "NM", [[1, 250, "pack"]]); // withdrawn
  await copies(await find("SVP SWSH020", "holo staff+worlds-2019"), "en", "NM", [[1, 30, "trade"]]); // without a price
  const ownCard = await copies(await find(own), "en", "EX", [[1, 10, "purchase", 150 + more]]);
  const beams = await copies(await find("mrd 5"), "it", "PL", [[1, 120, "pack"], [-1, 50, "loss"]]); // none any more, and its photo is still there
  for (const holding of [magicians, beams]) await add("INSERT INTO portfolio.holding_photo (holding_id, file_name) VALUES ($1, $2 || '-' || gen_random_uuid() || '.jpg')", [holding, user]);

  // ---------- collections ----------
  const customSet = await add("INSERT INTO portfolio.custom_set (user_id, name, description) VALUES ($1, $2, 'The ones to find') RETURNING custom_set_id AS id", [user, `${word} list`]);
  const list = [ash, magician, sephiroth, await find("MEW 151")];
  for (const [i, { printingId }] of list.entries()) await add("INSERT INTO portfolio.custom_set_card (custom_set_id, printing_id, position) VALUES ($1, $2, $3)", [customSet, printingId, i + 1]);

  const collection = async (what: string, { game = null as string | null, set = null as string | null, custom = null as string | null, where = null as string | null, hue = 210 }, inside: [holding: string, copies: number][]) => {
    const id = await add(
      `INSERT INTO portfolio.collection (user_id, name, description, hue, game_id, followed_set_id, custom_set_id, place_id)
       VALUES ($1, $2, $3, $4, (SELECT game_id FROM catalog.game WHERE code = $5), $6, $7, $8) RETURNING collection_id AS id`,
      [user, `${word} ${what}`, `The ${what} of ${name}`, hue + more, game, set, custom, where]);
    for (const [i, [holding, copies]] of inside.entries()) {
      await add("INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity, added_at) VALUES ($1, $2, $3, now() - $4 * interval '1 minute')", [id, holding, copies, 60 - i]);
    }
    return id;
  };
  const favourites = await collection("favourites", { where: binder }, [[magicians, 1], [sephiroths, 1], [ownCard, 1]]);
  await collection("151", { game: "pokemon", set: (await find("MEW 006")).setId, hue: 30 }, [[special, 1], [zard, 1]]);
  await collection("wanted", { custom: customSet, hue: 120 }, [[ashes, 1]]);
  await collection("lands", { game: "magic", where: box, hue: 80 }, [[islands, 2]]);
  await owner.query(`
    INSERT INTO portfolio.binder_pocket (collection_id, page, pocket, variant_id)
    SELECT collection_id, 1, row_number() OVER (PARTITION BY collection_id ORDER BY added_at), variant_id
      FROM portfolio.collection_item JOIN portfolio.holding USING (holding_id) WHERE user_id = $1`, [user]);

  // ---------- wishes, alerts, trades, filters ----------
  const wish = "INSERT INTO portfolio.wishlist_item (user_id, printing_id, variant_id, lang_code, condition_code, max_price, currency, kind, paid_price, paid_currency, collection_id, note, triggered_on, triggered_price)";
  await add(`${wish} VALUES ($1, $2, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`, [user, (await find("MEW 151")).printingId]);
  const bolt = await find("fin 116", "etched");
  await add(`${wish} VALUES ($1, $2, $3, 'en', 'NM', $4, 'EUR', NULL, NULL, NULL, NULL, NULL, current_date - 1, 8)`, [user, bolt.printingId, bolt.variantId, 10 + more]);
  const charizard = await find("BS 4", "holo unlimited");
  await add(`${wish} VALUES ($1, $2, $3, 'it', 'EX', 100, 'EUR', 'purchase', 350, 'EUR', $4, $5, NULL, NULL)`, [user, charizard.printingId, charizard.variantId, favourites, `For ${name}`]);
  await add("INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency) VALUES ($1, $2, 'above', $3, 'EUR')", [user, magician.variantId, 400 + more]);
  await add(
    "INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency, is_active, triggered_on, triggered_price) VALUES ($1, $2, 'below', $3, 'EUR', false, current_date - 1, 55)",
    [user, sephiroth.variantId, 60 + more]);
  await add("INSERT INTO portfolio.trade_exclusion (user_id, variant_id) VALUES ($1, $2)", [user, island.variantId]);
  const nothing = { query: "", sets: [], collections: [], free: false, places: [], languages: [], rarities: [], conditions: [], finishes: [] };
  await add("INSERT INTO portfolio.saved_filter (user_id, name, criteria) VALUES ($1, $2, $3)", [user, `${word} Italian`, { ...nothing, places: [box], languages: ["it"] }]);

  // ---------- notices, the last change, a file that is not confirmed yet ----------
  await add("INSERT INTO portfolio.set_notification (user_id, set_id, kind) SELECT $1, set_id, CASE slug WHEN 'me09' THEN 'announced' ELSE 'released' END FROM catalog.card_set WHERE slug IN ('me09', 'chimera-duelists')", [user]);
  await add("INSERT INTO portfolio.set_reminder (user_id, set_id) SELECT $1, set_id FROM catalog.card_set WHERE slug = 'hob'", [user]);
  await add("INSERT INTO portfolio.change (user_id, change_id, operation, before, answer) VALUES ($1, gen_random_uuid(), 'places.update', $2, '{}')",
    [user, { placeId: box, fields: { name: [`${word} old box`, `${word} box`] } }]);
  const draft = await add(
    `INSERT INTO portfolio.import_draft (user_id, file_name, content, separator, has_header, fields, default_day, default_kind, default_currency)
     VALUES ($1, $2, $3, ';', true, '{code,quantity}', current_date, 'pack', 'EUR') RETURNING import_draft_id AS id`,
    [user, `${word.toLowerCase()}-new.csv`, `code;copies\nMRD-127;${1 + more}\nBLCR-EN015;1\nNOBODY-001;1\nLOB-001;many\n`]);
  const faith = await find("MRD-127", "unlimited");
  const twins = (await owner.query<Version>(findVersion("BLCR-EN015"))).rows.map(({ printingId }) => printingId);
  const row = `INSERT INTO portfolio.import_draft_row (import_draft_id, line, state, raw, problems, doubt, found_by, candidates, fitting, printing_id, variant_id, lang_code, condition_code, quantity, occurred_on, kind)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, cardinality($8::bigint[]), $9, $10, 'it', 'NM', $11, current_date, 'pack')`;
  await add(row, [draft, 2, "ready", { code: "MRD-127", quantity: String(1 + more) }, "[]", null, "code", [faith.printingId], faith.printingId, faith.variantId, 1 + more]);
  await add(row, [draft, 3, "choose", { code: "BLCR-EN015", quantity: "1" }, "[]", "many", "code", twins, null, null, 1]);
  await add(row, [draft, 4, "missing", { code: "NOBODY-001", quantity: "1" }, "[]", null, null, [], null, null, 1]);
  await add(row, [draft, 5, "bad", { code: "LOB-001", quantity: "many" }, JSON.stringify([{ field: "quantity", problem: "quantity" }]), null, null, [], null, null, 1]);

  // ---------- prices and value of ninety days ----------
  await add(`
    INSERT INTO market.price_history (variant_id, source_id, captured_on, currency, metric, reference_price) -- only of what somebody owns, as the real ones
    SELECT variant_id, source_id, current_date - n, currency, metric, greatest(0.02, round((reference_price * (1 + 0.2 * sin(n / 20.0)))::numeric, 2))
      FROM market.price_current, generate_series(0, 90) n WHERE variant_id IN (SELECT variant_id FROM portfolio.holding WHERE user_id = $1) ON CONFLICT DO NOTHING`, [user]);
  await add("SELECT portfolio.snapshot_value($1, current_date - n) FROM generate_series(0, 90) n", [user]);
  await add("UPDATE portfolio.app_user SET value_due_from = current_date + 1 WHERE user_id = $1", [user]);
  return user;
}
