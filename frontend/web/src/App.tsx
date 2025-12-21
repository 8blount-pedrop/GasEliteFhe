import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface GasPathData {
  id: string;
  name: string;
  encryptedValue: number;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
}

interface GasAnalysis {
  cost: number;
  time: number;
  security: number;
  efficiency: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [gasPaths, setGasPaths] = useState<GasPathData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingPath, setCreatingPath] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newPathData, setNewPathData] = useState({ name: "", gasCost: "", description: "" });
  const [selectedPath, setSelectedPath] = useState<GasPathData | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filteredPaths, setFilteredPaths] = useState<GasPathData[]>([]);
  const [stats, setStats] = useState({ total: 0, verified: 0, averageCost: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  useEffect(() => {
    const filtered = gasPaths.filter(path =>
      path.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      path.description.toLowerCase().includes(searchTerm.toLowerCase())
    );
    setFilteredPaths(filtered);
  }, [searchTerm, gasPaths]);

  useEffect(() => {
    const total = gasPaths.length;
    const verified = gasPaths.filter(p => p.isVerified).length;
    const avg = gasPaths.length > 0
      ? gasPaths.reduce((sum, p) => sum + p.publicValue1, 0) / gasPaths.length
      : 0;
    setStats({ total, verified, averageCost: avg });
  }, [gasPaths]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setGasPaths([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const pathsList: GasPathData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          pathsList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: 0,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setGasPaths(pathsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setGasPaths([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createPath = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingPath(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const gasValue = parseInt(newPathData.gasCost) || 0;
      const businessId = `path-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, gasValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newPathData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        gasValue + 10,
        gasValue + 20,
        newPathData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Path created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewPathData({ name: "", gasCost: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingPath(false); 
    }
  };

  const handleDecryptClick = async (path: GasPathData) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    return await decryptData(path.id);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const analyzePath = (path: GasPathData): GasAnalysis => {
    const cost = path.isVerified ? (path.decryptedValue || 0) : (path.publicValue1 || 0);
    const time = Math.max(1, Math.min(10, 10 - Math.log(cost + 1)));
    const security = 80 + (cost % 20);
    const efficiency = Math.min(100, Math.round((100 - cost) * 1.5));
    
    return { cost, time, security, efficiency };
  };

  const renderStats = () => {
    return (
      <div className="stats-panel">
        <div className="stat-item">
          <div className="stat-value metal-text">{stats.total}</div>
          <div className="stat-label">Total Paths</div>
        </div>
        <div className="stat-item">
          <div className="stat-value metal-text">{stats.verified}</div>
          <div className="stat-label">FHE Verified</div>
        </div>
        <div className="stat-item">
          <div className="stat-value metal-text">{stats.averageCost.toFixed(1)}</div>
          <div className="stat-label">Avg Gas Cost</div>
        </div>
      </div>
    );
  };

  const renderChart = (path: GasPathData) => {
    const analysis = analyzePath(path);
    
    return (
      <div className="analysis-chart">
        <div className="chart-row">
          <div className="chart-label">Gas Cost</div>
          <div className="chart-bar">
            <div 
              className="bar-fill" 
              style={{ width: `${Math.min(100, analysis.cost)}%` }}
            >
              <span className="bar-value">{analysis.cost}</span>
            </div>
          </div>
        </div>
        <div className="chart-row">
          <div className="chart-label">Time</div>
          <div className="chart-bar">
            <div 
              className="bar-fill" 
              style={{ width: `${analysis.time * 10}%` }}
            >
              <span className="bar-value">{analysis.time}</span>
            </div>
          </div>
        </div>
        <div className="chart-row">
          <div className="chart-label">Security</div>
          <div className="chart-bar">
            <div 
              className="bar-fill" 
              style={{ width: `${analysis.security}%` }}
            >
              <span className="bar-value">{analysis.security}</span>
            </div>
          </div>
        </div>
        <div className="chart-row">
          <div className="chart-label">Efficiency</div>
          <div className="chart-bar">
            <div 
              className="bar-fill" 
              style={{ width: `${analysis.efficiency}%` }}
            >
              <span className="bar-value">{analysis.efficiency}</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderHistory = () => {
    const recentPaths = gasPaths.slice(0, 5);
    
    return (
      <div className="history-panel">
        <h3>Recent Operations</h3>
        <div className="history-list">
          {recentPaths.map(path => (
            <div key={path.id} className="history-item">
              <div className="history-name">{path.name}</div>
              <div className="history-status">
                {path.isVerified ? "✅ Verified" : "🔒 Encrypted"}
              </div>
              <div className="history-time">
                {new Date(path.timestamp * 1000).toLocaleTimeString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="metal-spinner"></div>
      <p>Loading Gas Optimizer...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>GasEliteFhe</h1>
        </div>
        
        <div className="header-actions">
          <div className="search-bar">
            <input
              type="text"
              placeholder="Search paths..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Path
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content">
        <div className="center-converter">
          <div className="converter-header">
            <h2>Gas Optimizer Elite</h2>
            <p>FHE powered cross-chain gas optimization</p>
          </div>
          
          <div className="converter-body">
            <div className="input-section">
              <div className="input-group">
                <label>Gas Cost (FHE Encrypted)</label>
                <input 
                  type="number" 
                  placeholder="Enter gas cost..."
                  className="metal-input"
                />
              </div>
              <div className="input-group">
                <label>Chain Selection</label>
                <select className="metal-select">
                  <option>Ethereum</option>
                  <option>Polygon</option>
                  <option>Arbitrum</option>
                  <option>Optimism</option>
                </select>
              </div>
              <button className="convert-btn metal-button">
                Calculate Optimal Path
              </button>
            </div>
            
            <div className="result-section">
              <div className="result-header">
                <h3>Optimized Path</h3>
                <span className="fhe-badge">FHE Protected</span>
              </div>
              <div className="result-content">
                <div className="result-item">
                  <span>Total Cost:</span>
                  <strong>0.05 ETH</strong>
                </div>
                <div className="result-item">
                  <span>Time:</span>
                  <strong>2.5 min</strong>
                </div>
                <div className="result-item">
                  <span>Security:</span>
                  <strong>High</strong>
                </div>
                <button className="save-btn metal-button">
                  Save Encrypted
                </button>
              </div>
            </div>
          </div>
        </div>
        
        <div className="dashboard-section">
          {renderStats()}
          {renderHistory()}
          
          <div className="announcement-panel">
            <h3>System Status</h3>
            <div className="announcement-list">
              <div className="announcement-item success">
                <div className="announcement-icon">✓</div>
                <div className="announcement-text">FHE System Active</div>
              </div>
              <div className="announcement-item info">
                <div className="announcement-icon">ℹ️</div>
                <div className="announcement-text">5 chains monitored</div>
              </div>
              <div className="announcement-item warning">
                <div className="announcement-icon">⚠️</div>
                <div className="announcement-text">Ethereum gas high</div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="paths-section">
          <div className="section-header">
            <h2>Gas Paths</h2>
            <div className="header-actions">
              <button 
                onClick={loadData} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          <div className="paths-list">
            {filteredPaths.length === 0 ? (
              <div className="no-paths">
                <p>No gas paths found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                >
                  Create First Path
                </button>
              </div>
            ) : filteredPaths.map((path, index) => (
              <div 
                className={`path-item ${selectedPath?.id === path.id ? "selected" : ""} ${path.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedPath(path)}
              >
                <div className="path-header">
                  <div className="path-title">{path.name}</div>
                  <div className="path-status">
                    {path.isVerified ? "✅ Verified" : "🔐 Encrypted"}
                  </div>
                </div>
                <div className="path-meta">
                  <span>Public Cost: {path.publicValue1}</span>
                  <span>Time: {new Date(path.timestamp * 1000).toLocaleDateString()}</span>
                </div>
                <div className="path-description">{path.description}</div>
                <div className="path-creator">By: {path.creator.substring(0, 6)}...{path.creator.substring(38)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreatePath 
          onSubmit={createPath} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingPath} 
          pathData={newPathData} 
          setPathData={setNewPathData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedPath && (
        <PathDetailModal 
          path={selectedPath} 
          onClose={() => { 
            setSelectedPath(null);
          }} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedPath)}
          renderChart={renderChart}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="metal-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreatePath: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  pathData: any;
  setPathData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, pathData, setPathData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'gasCost') {
      const intValue = value.replace(/[^\d]/g, '');
      setPathData({ ...pathData, [name]: intValue });
    } else {
      setPathData({ ...pathData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-path-modal">
        <div className="modal-header">
          <h2>New Gas Path</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Gas cost encrypted with FHE</p>
          </div>
          
          <div className="form-group">
            <label>Path Name *</label>
            <input 
              type="text" 
              name="name" 
              value={pathData.name} 
              onChange={handleChange} 
              placeholder="Enter name..." 
              className="metal-input"
            />
          </div>
          
          <div className="form-group">
            <label>Gas Cost (Integer) *</label>
            <input 
              type="number" 
              name="gasCost" 
              value={pathData.gasCost} 
              onChange={handleChange} 
              placeholder="Enter gas cost..." 
              className="metal-input"
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted</div>
          </div>
          
          <div className="form-group">
            <label>Description</label>
            <textarea 
              name="description" 
              value={pathData.description} 
              onChange={handleChange} 
              placeholder="Enter description..." 
              className="metal-textarea"
              rows={3}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !pathData.name || !pathData.gasCost} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Path"}
          </button>
        </div>
      </div>
    </div>
  );
};

const PathDetailModal: React.FC<{
  path: GasPathData;
  onClose: () => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  renderChart: (path: GasPathData) => JSX.Element;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ path, onClose, isDecrypting, decryptData, renderChart, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    
    if (!isFhevmInitialized) {
      return;
    }
    
    await decryptData();
  };

  return (
    <div className="modal-overlay">
      <div className="path-detail-modal">
        <div className="modal-header">
          <h2>Path Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="path-info">
            <div className="info-item">
              <span>Name:</span>
              <strong>{path.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{path.creator.substring(0, 6)}...{path.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(path.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Public Cost:</span>
              <strong>{path.publicValue1}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Gas Data</h3>
            
            <div className="data-row">
              <div className="data-label">Gas Cost:</div>
              <div className="data-value">
                {path.isVerified && path.decryptedValue ? 
                  `${path.decryptedValue} (Verified)` : 
                  "🔐 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing..."
                >
                  Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${path.isVerified ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "Verifying..."
                  ) : path.isVerified ? (
                    "✅ Verified"
                  ) : (
                    "🔓 Verify Decryption"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Protection</strong>
                <p>Gas cost encrypted with FHE. Verify to decrypt.</p>
              </div>
            </div>
          </div>
          
          <div className="analysis-section">
            <h3>Path Analysis</h3>
            {renderChart(path)}
            
            <div className="decrypted-values">
              <div className="value-item">
                <span>Status:</span>
                <strong>
                  {path.isVerified ? 
                    "Verified" : 
                    "Encrypted"
                  }
                </strong>
                <span className={`data-badge ${path.isVerified ? 'verified' : 'encrypted'}`}>
                  {path.isVerified ? 'Verified' : 'Encrypted'}
                </span>
              </div>
              <div className="value-item">
                <span>Description:</span>
                <strong>{path.description}</strong>
              </div>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!path.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;