/** The search settings Starlight hands to its search box; it ships no types for this module. */
declare module 'virtual:starlight/pagefind-config' {
  export const pagefindUserConfig: { readonly mergeIndex?: { readonly bundlePath: string }[] };
}
