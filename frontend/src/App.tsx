import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import TopologyEditor from './pages/TopologyEditor';
import VMList from './pages/VMList';
import Monitoring from './pages/Monitoring';

function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/topology" element={<TopologyEditor />} />
        <Route path="/vms" element={<VMList />} />
        <Route path="/monitoring" element={<Monitoring />} />
      </Routes>
    </Layout>
  );
}

export default App;
