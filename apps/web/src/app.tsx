import { MetaProvider, Title } from "@solidjs/meta";
import { Router } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { Suspense } from "solid-js";
import SiteFooter from "~/components/SiteFooter";
import SiteNav from "~/components/SiteNav";
import "./app.css";

export default function App() {
  return (
    <Router
      root={(props) => (
        <>
          <MetaProvider>
            <Title>UMKM Smart</Title>
            <SiteNav />
            <Suspense>{props.children}</Suspense>
            <SiteFooter />
          </MetaProvider>
        </>
      )}
    >
      <FileRoutes />
    </Router>
  );
}
