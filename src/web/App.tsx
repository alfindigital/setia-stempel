import { Dasbor } from "./pages/Dasbor";
import { Home } from "./pages/Home";
import { Kasir } from "./pages/Kasir";
import { Masuk } from "./pages/Masuk";
import { Pasang } from "./pages/Pasang";
import { Standee } from "./pages/Standee";
import { usePath } from "./router";

export function App() {
  const path = usePath();
  if (path.startsWith("/masuk/")) return <Masuk token={path.slice("/masuk/".length)} />;
  if (path.startsWith("/pasang/")) return <Pasang token={path.slice("/pasang/".length)} />;
  if (path === "/kasir") return <Kasir />;
  if (path === "/dasbor/standee") return <Standee />;
  if (path.startsWith("/dasbor")) return <Dasbor />;
  return <Home />;
}
