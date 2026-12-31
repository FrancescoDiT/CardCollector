/** Where the copies are in the house. */
export const places = {
  title: "Places",
  text: "Where you keep the cards at home. Free copies have their own place, copies in a collection are where the collection is.",
  new: "New place",
  none: "No place",
  withoutPlace: "Copies without a place",
  inside: "{n, plural, one {collection: {names}} other {collections: {names}}}",
  empty: { title: "No places yet", text: "Add a box, a binder or a display case, then say what is inside from the page of a card or of a collection." },
  kind: { title: "Kind", box: "Box", binder: "Binder", display: "Display case" },
  form: { name: "Name", example: "Box 3", required: "Write a name", add: "Add place", edit: "Edit place" },
  added: "Place added: {name}",
  changed: "Place changed: {name}",
  editOf: "Edit {name}",
  deleteOf: "Delete {name}",
  delete: {
    title: "Delete \"{name}\"?",
    text: "{n, plural, =0 {There is no copy in here.} one {# copy stays without a place. The card stays yours.} other {# copies stay without a place. The cards stay yours.}}",
    collections: "{n, plural, one {Collection kept here: {names}.} other {Collections kept here: {names}.}}",
    yes: "Delete place",
    done: "Place deleted: {name}",
  },
  /** The button with the place of something, and its list. */
  current: "{what}: {place}",
  spot: "Exact spot",
  spotExample: "Row 2, page 12",
  /** The photos of the copies, under the list of the places. */
  space: { title: "Photos of your copies", none: "No photo yet. You add them from the page of a card.", some: "{n, plural, one {# photo} other {# photos}}, {size}" },
} as const;
