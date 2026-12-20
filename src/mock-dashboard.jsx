import React from "react";
import { createRoot } from "react-dom/client";
import ClientTestingDashboard from "./components/ClientTestingDashboard.jsx";

function MockApp() {
  const mode = new URLSearchParams(window.location.search).get("portalMock") || "new";
  return <ClientTestingDashboard project={{id:`MOCK-${mode.toUpperCase()}`,service:"App Testing",platform:mode==="ios"?"ios":"android"}} onChat={()=>{}} onFeedbackSubmitted={()=>{}} />;
}

createRoot(document.getElementById("root")).render(<MockApp />);
