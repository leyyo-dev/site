declare namespace App {
  interface Locals {
    /**
     * The line of the platform the page is rendered for (`'2'`), set by the routes of a line once
     * the site has more than one; without it a page is in the current line.
     */
    line?: string;
  }
}
