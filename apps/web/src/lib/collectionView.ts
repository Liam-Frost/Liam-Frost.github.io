/** The collection's remembered view: poster grid or list. */
export type CollectionView = "grid" | "list";

export const COLLECTION_VIEW_KEY = "collectionView";

export function readCollectionView(): CollectionView {
  try {
    return localStorage.getItem(COLLECTION_VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}
