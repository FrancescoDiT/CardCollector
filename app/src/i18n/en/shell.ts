/** The frame around every page: navigation, header, windows, messages, and the pages that say what went wrong. */
export const shell = {
  pages: "Pages",
  game: "Game",
  menuOf: "Menu of {name}",
  signOut: "Sign out",
  messages: "Messages",
  closeMessage: "Close the message",
  sessionEnded: {
    title: "Your session has ended",
    text: "Sign in again to go on. What you wrote on the page is still there.",
    userName: "User name",
    other: "Sign in as somebody else",
  },
  notFound: {
    title: "This page does not exist",
    text: "The address is wrong, or what was here is no longer there.",
    back: "Go to the overview",
  },
} as const;
