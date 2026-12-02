import {AdminShell} from '../../components/admin-shell';
import {AdminPlugins} from '../../components/admin-plugins';
export default function Page(){return <AdminShell permission="admin.plugin.manage"><AdminPlugins/></AdminShell>;}
