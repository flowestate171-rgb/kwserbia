import { Suspense } from "react";
import { ResultsView } from "./ResultsView";

export default function SearchResultsPage() {
  return (
    <Suspense>
      <ResultsView />
    </Suspense>
  );
}
