import { QueryClient } from "@tanstack/react-query"
import { createRouter } from "@tanstack/react-router"
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query"
import { DefaultCatchBoundary } from "~/components/DefaultCatchBoundary"
import { NotFound } from "~/components/NotFound"
import { Pending } from "~/components/Pending"
import { routeTree } from "./routeTree.gen"

export function getRouter() {
  const queryClient = new QueryClient()

  let isNewPage = false

  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    defaultErrorComponent: DefaultCatchBoundary,
    defaultNotFoundComponent: () => <NotFound />,
    defaultPendingComponent: Pending,
    scrollRestoration: true,
    scrollToTopSelectors: [
      () => (isNewPage ? document.querySelector("[data-scroll-container]") : null),
    ],
    // Do not cache route's data after it's unloaded
    defaultGcTime: 0,
  })

  if (typeof document !== "undefined") {
    history.scrollRestoration = "manual"
    router.history.subscribe(({ action }) => {
      isNewPage = action.type === "PUSH" || action.type === "REPLACE"
    })
  }

  setupRouterSsrQueryIntegration({
    router,
    queryClient,
    // optional:
    // handleRedirects: true,
    // wrapQueryClient: true,
  })

  return router
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
