import {AdminShell} from '../../components/admin-shell';
import {AdminMenus} from '../../components/admin-menus';
export default function Page(){return <AdminShell permission="admin.menu.manage"><AdminMenus/></AdminShell>;}
