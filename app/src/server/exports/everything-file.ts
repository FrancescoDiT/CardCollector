// Everything that the person has saved, readable also without the app (WU-52, step 11). Each table of the person is in one of the two lists, and a test looks that none is missing.
import "server-only";
import type { RawBuilder } from "kysely";
import { sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { cardName, setName } from "../sql/name.ts";
import { amount, money, priceOf } from "../sql/price.ts";
import type { Subject } from "../subject.ts";
import { download, inParts, type Asked } from "./download.ts";

type Sql = RawBuilder<unknown>;
type Section = {
  table: string;
  /** Its name in the file. */
  section: string;
  /** The keys and the values of a row. */
  keys: (viewer: Looks) => Sql;
  /** What comes after FROM. */
  from: (owner: Subject) => Sql;
};

// Number and rarity are the ones of the catalogue, also "277-old35" and "unknown"
const card = (viewer: Looks) => sql`'game', g.code, 'set', upper(s.code), 'setName', ${setName(viewer, "s")} ->> 'text', 'number', p.collector_number,
  'name', ${cardName(viewer, "c")} ->> 'text', 'rarity', (SELECT rarity.name FROM catalog.rarity WHERE rarity.rarity_id = p.rarity_id)`;
const version = sql`'finish', v.finish, 'edition', v.edition, 'detail', v.detail, 'size', v.size`;
const withCard = (printing: Sql) => sql`JOIN catalog.printing p ON p.printing_id = ${printing} JOIN catalog.card c ON c.card_id = p.card_id
  JOIN catalog.card_set s ON s.set_id = p.set_id JOIN catalog.game g ON g.game_id = p.game_id`;
const withVersion = (variant: Sql) => sql`JOIN catalog.printing_variant v ON v.variant_id = ${variant} ${withCard(sql`v.printing_id`)}`;
const withSet = sql`JOIN catalog.card_set s ON s.set_id = t.set_id JOIN catalog.game g ON g.game_id = s.game_id`;
const set = (viewer: Looks) => sql`'setId', t.set_id, 'game', g.code, 'set', upper(s.code), 'setName', ${setName(viewer, "s")} ->> 'text'`;
/** An amount with its currency, null when there is none. */
const price = (value: string, currency: string) => sql`CASE WHEN ${sql.ref(value)} IS NOT NULL THEN ${money(sql.ref(value), sql.ref(currency))} END`;

/** In the order of the file. */
export const SECTIONS: readonly Section[] = [
  {
    // Without `calendar_token`: who has it reads the calendar of the person, and this file goes from hand to hand
    table: "app_user", section: "account",
    keys: () => sql`'userName', t.username, 'interfaceLanguage', t.ui_lang, 'cardLanguage', t.default_card_lang, 'condition', t.default_condition, 'currency', t.currency,
      'priceSource', (SELECT source.name FROM ingest.source WHERE source.source_id = t.price_source_id), 'copiesToKeep', t.keep_copies, 'settings', t.ui_settings, 'createdAt', t.created_at`,
    from: ({ userId }) => sql`portfolio.app_user t WHERE t.user_id = ${userId}`,
  },
  {
    table: "place", section: "places",
    keys: () => sql`'placeId', t.place_id, 'name', t.name, 'kind', t.kind`,
    from: ({ userId }) => sql`portfolio.place t WHERE t.user_id = ${userId} ORDER BY t.place_id`,
  },
  {
    // The ones without copies stay, because their movements point to them
    table: "holding", section: "copies",
    keys: (viewer) => sql`'holdingId', t.holding_id, 'variantId', t.variant_id, ${card(viewer)}, ${version}, 'language', t.lang_code, 'condition', t.condition_code,
      'gradingCompany', t.grading_company, 'grade', t.grade, 'quantity', t.quantity, 'inCollections', t.allocated, 'placeId', t.place_id, 'placeNote', t.place_note,
      'price', CASE WHEN price.eur IS NOT NULL THEN ${money(amount(viewer, sql`price.eur`), sql`${viewer.currency}::text`)} END, 'createdAt', t.created_at`,
    from: (owner) => sql`portfolio.holding t ${withVersion(sql`t.variant_id`)}
      LEFT JOIN LATERAL ${priceOf(owner, sql`t.variant_id`, sql`t.lang_code`, sql`t.condition_code`)} price ON true WHERE t.user_id = ${owner.userId} ORDER BY t.holding_id`,
  },
  {
    table: "movement", section: "movements",
    keys: () => sql`'movementId', t.movement_id, 'holdingId', t.holding_id, 'copies', t.delta, 'kind', t.kind, 'day', t.occurred_on, 'price', ${price("t.unit_price", "t.currency")},
      'note', t.note, 'importId', t.import_batch_id, 'createdAt', t.created_at`,
    from: ({ userId }) => sql`portfolio.movement t JOIN portfolio.holding h USING (holding_id) WHERE h.user_id = ${userId} ORDER BY t.movement_id`,
  },
  {
    // The pictures are not in the file, only their names
    table: "holding_photo", section: "photos",
    keys: () => sql`'photoId', t.photo_id, 'holdingId', t.holding_id, 'fileName', t.file_name, 'addedAt', t.added_at`,
    from: ({ userId }) => sql`portfolio.holding_photo t JOIN portfolio.holding h USING (holding_id) WHERE h.user_id = ${userId} ORDER BY t.photo_id`,
  },
  {
    table: "import_batch", section: "imports",
    keys: () => sql`'importId', t.import_batch_id, 'fileName', t.file_name, 'createdAt', t.created_at`,
    from: ({ userId }) => sql`portfolio.import_batch t WHERE t.user_id = ${userId} ORDER BY t.import_batch_id`,
  },
  {
    table: "collection", section: "collections",
    keys: (viewer) => sql`'collectionId', t.collection_id, 'name', t.name, 'description', t.description, 'game', g.code, 'hue', t.hue, 'placeId', t.place_id,
      'completes', CASE WHEN s.set_id IS NOT NULL THEN json_build_object('setId', s.set_id, 'set', upper(s.code), 'setName', ${setName(viewer, "s")} ->> 'text') END,
      'completesCustomSetId', t.custom_set_id, 'createdAt', t.created_at`,
    from: ({ userId }) => sql`portfolio.collection t LEFT JOIN catalog.game g ON g.game_id = t.game_id LEFT JOIN catalog.card_set s ON s.set_id = t.followed_set_id
      WHERE t.user_id = ${userId} ORDER BY t.collection_id`,
  },
  {
    table: "collection_item", section: "collectionCopies",
    keys: () => sql`'collectionId', t.collection_id, 'holdingId', t.holding_id, 'quantity', t.quantity, 'addedAt', t.added_at`,
    from: ({ userId }) => sql`portfolio.collection_item t JOIN portfolio.collection o USING (collection_id) WHERE o.user_id = ${userId} ORDER BY t.collection_id, t.holding_id`,
  },
  {
    // Only of the collections that somebody has arranged
    table: "binder_pocket", section: "binderPockets",
    keys: (viewer) => sql`'collectionId', t.collection_id, 'page', t.page, 'pocket', t.pocket, 'variantId', t.variant_id, ${card(viewer)}, ${version}`,
    from: ({ userId }) => sql`portfolio.binder_pocket t JOIN portfolio.collection o USING (collection_id) ${withVersion(sql`t.variant_id`)}
      WHERE o.user_id = ${userId} ORDER BY t.collection_id, t.page, t.pocket`,
  },
  {
    table: "custom_set", section: "customSets",
    keys: () => sql`'customSetId', t.custom_set_id, 'name', t.name, 'description', t.description, 'createdAt', t.created_at`,
    from: ({ userId }) => sql`portfolio.custom_set t WHERE t.user_id = ${userId} ORDER BY t.custom_set_id`,
  },
  {
    table: "custom_set_card", section: "customSetCards",
    keys: (viewer) => sql`'customSetId', t.custom_set_id, 'position', t.position, 'printingId', t.printing_id, ${card(viewer)}`,
    from: ({ userId }) => sql`portfolio.custom_set_card t JOIN portfolio.custom_set o USING (custom_set_id) ${withCard(sql`t.printing_id`)}
      WHERE o.user_id = ${userId} ORDER BY t.custom_set_id, t.position`,
  },
  {
    // Null is what was left open: any version, language, condition or price
    table: "wishlist_item", section: "wishes",
    keys: (viewer) => sql`'wishId', t.wishlist_item_id, 'printingId', t.printing_id, 'variantId', t.variant_id, ${card(viewer)}, ${version}, 'language', t.lang_code, 'condition', t.condition_code,
      'maxPrice', ${price("t.max_price", "t.currency")}, 'reachedOn', t.triggered_on, 'reachedPrice', ${price("t.triggered_price", "t.currency")}, 'readAt', t.read_at,
      'registration', json_build_object('kind', t.kind, 'price', ${price("t.paid_price", "t.paid_currency")}, 'collectionId', t.collection_id, 'note', t.note), 'addedAt', t.added_at`,
    from: ({ userId }) => sql`portfolio.wishlist_item t LEFT JOIN catalog.printing_variant v ON v.variant_id = t.variant_id ${withCard(sql`t.printing_id`)}
      WHERE t.user_id = ${userId} ORDER BY t.wishlist_item_id`,
  },
  {
    table: "price_alert", section: "priceAlerts",
    keys: (viewer) => sql`'alertId', t.price_alert_id, 'variantId', t.variant_id, ${card(viewer)}, ${version}, 'direction', t.direction, 'price', ${price("t.threshold", "t.currency")},
      'active', t.is_active, 'reachedOn', t.triggered_on, 'reachedPrice', ${price("t.triggered_price", "t.currency")}, 'readAt', t.read_at, 'createdAt', t.created_at`,
    from: ({ userId }) => sql`portfolio.price_alert t ${withVersion(sql`t.variant_id`)} WHERE t.user_id = ${userId} ORDER BY t.price_alert_id`,
  },
  {
    table: "saved_filter", section: "savedFilters",
    keys: () => sql`'filterId', t.saved_filter_id, 'name', t.name, 'criteria', t.criteria, 'createdAt', t.created_at`,
    from: ({ userId }) => sql`portfolio.saved_filter t WHERE t.user_id = ${userId} ORDER BY t.saved_filter_id`,
  },
  {
    table: "trade_exclusion", section: "leftOutOfTrades",
    keys: (viewer) => sql`'variantId', t.variant_id, ${card(viewer)}, ${version}`,
    from: ({ userId }) => sql`portfolio.trade_exclusion t ${withVersion(sql`t.variant_id`)} WHERE t.user_id = ${userId} ORDER BY t.variant_id`,
  },
  {
    table: "set_reminder", section: "setReminders",
    keys: set,
    from: ({ userId }) => sql`portfolio.set_reminder t ${withSet} WHERE t.user_id = ${userId} ORDER BY t.set_id`,
  },
  {
    table: "set_notification", section: "setNotices",
    keys: (viewer) => sql`${set(viewer)}, 'kind', t.kind, 'createdAt', t.created_at, 'readAt', t.read_at`,
    from: ({ userId }) => sql`portfolio.set_notification t ${withSet} WHERE t.user_id = ${userId} ORDER BY t.created_at, t.set_id, t.kind`,
  },
  {
    // The database keeps them in euro
    table: "value_daily", section: "valueOfEachDay",
    keys: () => sql`'day', t.day, 'game', g.code, 'copies', t.cards, 'copiesWithPrice', t.priced_cards, 'value', ${money(sql`t.total_value`, sql`'EUR'`)}`,
    from: ({ userId }) => sql`portfolio.value_daily t JOIN catalog.game g USING (game_id) WHERE t.user_id = ${userId} ORDER BY t.day, t.game_id`,
  },
];

/** The tables of the person that are not in the file, and why. */
export const LEFT_OUT: Readonly<Record<string, string>> = {
  change: "what the undo of the last changes needs, not something that the person has saved",
  import_draft: "a file that is not imported yet: the person has it",
  import_draft_row: "a file that is not imported yet: the person has it",
};

export const everythingFile = (owner: Subject, viewer: Looks, asked: Asked) =>
  download(owner, asked, { type: "application/json", ending: "json" }, async function* (q: Reader) {
    let before = `{"app":"CardCollector","version":1,"exportedOn":"${asked.day}","language":"${viewer.language}"`;
    for (const { section, keys, from } of SECTIONS) {
      before += `,\n"${section}":[`;
      let comma = "\n";
      for await (const rows of inParts(q, sql<{ row: string }>`SELECT json_build_object(${keys(viewer)})::text AS row FROM ${from(owner)}`)) {
        if (rows.length === 0) continue;
        yield before + comma + rows.map(({ row }) => row).join(",\n");
        before = "";
        comma = ",\n";
      }
      before += "]";
    }
    yield `${before}}\n`;
  });
