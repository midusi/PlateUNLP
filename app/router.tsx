import { QueryClient } from "@tanstack/react-query"
import { createRouter } from "@tanstack/react-router"
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query"
import { DefaultCatchBoundary } from "~/components/DefaultCatchBoundary"
import { NotFound } from "~/components/NotFound"
import { Pending } from "~/components/Pending"
import { routeTree } from "./routeTree.gen"

export function getRouter() {
  const queryClient = new QueryClient()

  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    defaultErrorComponent: DefaultCatchBoundary,
    defaultNotFoundComponent: () => <NotFound />,
    defaultPendingComponent: Pending,
    scrollRestoration: false,
    // Do not cache route's data after it's unloaded
    defaultGcTime: 0,
  })

  if (typeof document !== "undefined") {
    router.history.subscribe(({ action }) => {
      const container = document.querySelector("[data-scroll-container]")
      if (!container) return

      if (action.type === "PUSH" || action.type === "REPLACE") {
        container.scrollTo({ top: 0 })
      } else if (action.type === "BACK" || action.type === "FORWARD") {
        setTimeout(() => {
          const c = document.querySelector("[data-scroll-container]")
          c?.scrollTo({ top: c.scrollHeight })
        }, 500)
      }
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
