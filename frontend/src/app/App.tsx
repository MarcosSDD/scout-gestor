import { Routes } from "react-router-dom";

import { authRoutes } from "./routes/authRoutes";
import { generalRoutes } from "./routes/generalRoutes";
import { personasRoutes } from "./routes/personasRoutes";
import { unidadesRoutes } from "./routes/unidadesRoutes";

function App() {
  return (
    <Routes>
      {authRoutes()}
      {personasRoutes()}
      {unidadesRoutes()}
      {generalRoutes()}
    </Routes>
  );
}

export default App;
