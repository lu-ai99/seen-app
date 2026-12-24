/**
 * three.js draws 3D and is large, so no page may import it at the top of a file.
 * A client component calls this inside useEffect; the browser then fetches it only on that screen.
 */
export const loadThree = () => import("three");
