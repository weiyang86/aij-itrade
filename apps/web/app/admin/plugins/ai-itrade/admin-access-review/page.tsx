import { AdminAccessReviewHost } from "./review-host";
export default function Page() { return <AdminAccessReviewHost testMode={process.env.APP_ENV === "test"} />; }
