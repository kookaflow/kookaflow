import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";

/** The visitor's user agent and touch points, on the server and in the browser. */
export const readVisitorDevice = createIsomorphicFn()
  .server(() => ({ userAgent: getRequestHeader("user-agent") ?? "", maxTouchPoints: 0 }))
  .client(() => ({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints }));
