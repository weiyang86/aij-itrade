import {AdminShell} from '../../components/admin-shell';
import {AdminAuthorizationOverview} from '../../components/admin-authorization-overview';
export default function Page(){return <AdminShell permission="admin.user.manage"><AdminAuthorizationOverview/></AdminShell>;}
