/** One sentence for each code of refusal, `src/i18n/errors.ts` gives them their values. It says what went wrong and what to do. */
export const errors = {
  // from any operation
  signedOut: "Your session has ended. Sign in again, then press again.",
  wrongOrigin:
    "The app is open at {address}, and from this address it accepts no changes. Whoever runs the server has to write it in APP_ORIGIN, or, if a proxy is in the middle, look at the headers that it passes.",
  invalidInput: "The server does not accept what was sent, and nothing was saved. Load the page again and try once more.",
  busy: "The server is busy. Try again in a moment.",
  unexpected: "Something went wrong on the server. Try again.",
  unexpectedWith: "Something went wrong on the server. Try again. If it goes on, give this reference to whoever runs it: {reference}.",
  // only from the browser
  noAnswer: "There is no connection with the server. When it is back you can press again: nothing is saved twice.",
  oldPage: "The app was updated. Load the page again to go on. What is typed here and not saved goes away.",
  // from more than one part of the app
  notFound: "It is no longer there. Maybe it was removed in another window.",
  nameTaken: "This name is already used. Choose another one.",
  futureDate: "The date cannot be after today.",
  changedMeanwhile: "Something changed in another window in the meantime, so nothing was saved. Look at the page as it is now, then try again.",
  fileTooLarge: "The file is too large. It can have {size} at most.",
  // copies
  notEnoughFree: "{free, plural, =0 {No copy is free.} one {Only # copy is free.} other {Only # copies are free.}}",
  notEnoughFreeIn: "{free, plural, =0 {No copy is free} one {Only # copy is free} other {Only # copies are free}}. The others are in {collections}.",
  notEnoughOnDay:
    "On {day} {available, plural, =0 {no copy can leave} one {only # copy can leave} other {only # copies can leave}}, or on that day or a later one there would be fewer than zero. Choose fewer copies or a later date.",
  copiesAssigned: "{copies, plural, one {# of these copies is} other {# of these copies are}} in {collections} now. Take {copies, plural, one {it} other {them}} out first.",
  leftLater: "Some of these copies went away on {day}. Cancel that movement first.",
  cardNotAccepted:
    "{limit, select, game {\"{name}\" takes only the cards of one game, and this card is of another one.} set {\"{name}\" takes only the cards of its set, and this card is not one of them.} other {\"{name}\" takes only the cards of its custom set, and this card is not one of them.}}",
  cardsDoNotFit: "{copies, plural, one {# copy does not fit and has} other {# copies do not fit and have}} to leave {collections}. Nothing was saved.",
  wishGone: "This wish is no longer there, or it is for another card now. Nothing was added.",
  importInUse:
    "The file cannot be cancelled because of {total, plural, one {# card} other {# cards}}: some copies were put in a collection or went away later. {names}.",
  // accounts
  wrongCredentials: "User name or password not correct. After several attempts you have to wait.",
  wrongPassword: "The password is not correct.",
  mustWait: "Too many wrong passwords in a row. You can try again after {time}.",
  mustWaitForHelp: "Too many wrong passwords in a row. Whoever runs the server can take the block away with a command, and the password stays the same.",
  passwordRefused:
    "{reason, select, tooShort {The password needs at least {min} characters.} tooLong {The password can have at most {max} characters.} onlyNames {It is only your user name or the name of the app. Add other words.} common {Too many people use this password. Choose another one.} other {The new password is the same as the current one.}}",
  registrationClosed: "The registration is closed. Ask whoever runs the app to open it.",
  administratorStays: "The account of the administrator cannot be deleted.",
  // filters, wishes, alerts, sets
  tooManySaved: "There are already 50 saved filters. Delete one first.",
  noPrice: "This version has no price today, so there is nothing to compare.",
  alertExists: "This version already has an alert.",
  alreadyReleased: "This set is already out.",
  // files and pictures
  notAPicture: "The app cannot open this file as a picture.",
  tooManyPhotos: "There are already {limit} photos of this copy. Delete one first.",
  sourceNotAnswering: "The site that gives this picture does not answer now. Try again later.",
  notText: "This is not a CSV file. If it comes from Excel, save it as CSV first.",
  emptyFile: "The file is empty.",
  tooManyRows: "The file has too many rows. It can have {limit} at most.",
  tooManyColumns: "The file has too many columns. It can have {limit} at most.",
  // the undo
  alreadyUndone: "This change was already taken back.",
  undoRefused: {
    copiesAssigned: "It cannot be undone: {copies, plural, one {# copy is} other {# copies are}} in {collections} now.",
    copiesGone: "It cannot be undone: {copies, plural, one {# copy} other {# copies}} went away later.",
    completes: "It cannot be undone: {n, plural, one {the collection {collections} completes} other {the collections {collections} complete}} this set now.",
    missing: "It cannot be undone: what it was about is no longer there.",
    superseded: "It cannot be undone alone: there is a later change of the same thing. Take that one back first.",
    taken: "It cannot be undone: something new has taken its place.",
  },
  aCollection: "a collection",
  /** What did not come back as it was, one sentence for each kind of note. */
  note: {
    copiesUsed: "{copies, plural, one {# copy did not go back in, because it is no longer free} other {# copies did not go back in, because they are no longer free}}.",
    copiesNotAccepted: "{copies, plural, one {# copy stays free} other {# copies stay free}}: the collection now takes only {takes}.",
    copiesNotAcceptedNow: "{copies, plural, one {# copy stays free} other {# copies stay free}}: the collection does not take {copies, plural, one {it} other {them}} now.",
    copiesSentBack: "{copies, plural, one {# copy is} other {# copies are}} free again: the collection takes only {takes} again.",
    copiesSentBackNow: "{copies, plural, one {# copy is} other {# copies are}} free again.",
    pocketTaken: "{copies, plural, one {# copy came back in another pocket, because its own was taken} other {# copies came back in other pockets, because theirs were taken}}.",
    collectionsLeftOut: "{n, plural, one {{collections} does not complete the set again, because it has changed} other {{collections} do not complete the set again, because they have changed}} in the meantime.",
    collectionMissing: "The collection is no longer there, so what came back is without it.",
    renamed: "The name was taken in the meantime, so the new one is \"{name}\".",
  },
  takes: { game: "cards of {game}", set: "the cards of \"{set}\"" },
} as const;
