import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-src';

interface PortfolioData {
  id: string;
  name: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  encryptedValueHandle?: string;
}

interface RebalanceStats {
  totalPortfolios: number;
  activeRebalances: number;
  avgPerformance: number;
  privacyScore: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [portfolios, setPortfolios] = useState<PortfolioData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingPortfolio, setCreatingPortfolio] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newPortfolioData, setNewPortfolioData] = useState({ name: "", value: "", description: "" });
  const [selectedPortfolio, setSelectedPortfolio] = useState<PortfolioData | null>(null);
  const [decryptedData, setDecryptedData] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [stats, setStats] = useState<RebalanceStats>({ totalPortfolios: 0, activeRebalances: 0, avgPerformance: 0, privacyScore: 0 });
  const [realtimeData, setRealtimeData] = useState({ signalStrength: 0, executionSpeed: 0, encryptionLevel: 100 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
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
          message: "FHEVM initialization failed." 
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
    const interval = setInterval(() => {
      setRealtimeData(prev => ({
        signalStrength: Math.min(100, prev.signalStrength + Math.random() * 10 - 5),
        executionSpeed: Math.min(100, prev.executionSpeed + Math.random() * 8 - 4),
        encryptionLevel: Math.max(50, prev.encryptionLevel + Math.random() * 6 - 3)
      }));
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setPortfolios([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const portfoliosList: PortfolioData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          portfoliosList.push({
            id: businessId,
            name: businessData.name,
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
      
      setPortfolios(portfoliosList);
      updateStats(portfoliosList);
    } catch (e) {
      console.error('Failed to load data:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setPortfolios([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (data: PortfolioData[]) => {
    const total = data.length;
    const active = data.filter(p => p.isVerified).length;
    const avgPerf = data.length > 0 ? data.reduce((sum, p) => sum + p.publicValue1, 0) / data.length : 0;
    const privacy = data.length > 0 ? (data.filter(p => p.isVerified).length / data.length) * 100 : 0;
    
    setStats({
      totalPortfolios: total,
      activeRebalances: active,
      avgPerformance: avgPerf,
      privacyScore: privacy
    });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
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
        message: "FHEVM initializing..." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createPortfolio = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingPortfolio(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const portfolioValue = parseInt(newPortfolioData.value) || 0;
      const businessId = `portfolio-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, portfolioValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newPortfolioData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        0,
        newPortfolioData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Confirming..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Portfolio created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewPortfolioData({ name: "", value: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingPortfolio(false); 
    }
  };

  const handleDecryptClick = async (portfolioId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(portfolioId);
  };

  const decryptData = async (portfolioId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(portfolioId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(portfolioId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(portfolioId, abiEncodedClearValues, decryptionProof)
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

  const handleTestConnection = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      const result = await contract.isAvailable();
      if (result) {
        setTransactionStatus({ visible: true, status: "success", message: "Connection test successful" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (error) {
      setTransactionStatus({ visible: true, status: "error", message: "Connection test failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading FHE Rebalancer...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>FHE Rebalancer</h1>
          <p>Private Automated Portfolio Management</p>
        </div>
        <div className="header-actions">
          <button onClick={handleTestConnection} className="test-btn">Test Connection</button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Portfolio
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="main-content">
        <div className="control-panel">
          <div className="panel-section">
            <h3>FHE Encryption Flow</h3>
            <div className="flow-diagram">
              <div className="flow-step">
                <div className="step-icon">1</div>
                <div className="step-desc">Input Integer Data</div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">2</div>
                <div className="step-desc">FHE Encryption</div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">3</div>
                <div className="step-desc">On-chain Storage</div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">4</div>
                <div className="step-desc">Private Rebalance</div>
              </div>
            </div>
          </div>

          <div className="panel-section">
            <h3>Statistics</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-label">Portfolios</div>
                <div className="stat-value">{stats.totalPortfolios}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Active</div>
                <div className="stat-value">{stats.activeRebalances}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Avg Perf</div>
                <div className="stat-value">{stats.avgPerformance.toFixed(1)}%</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Privacy</div>
                <div className="stat-value">{stats.privacyScore.toFixed(0)}%</div>
              </div>
            </div>
          </div>

          <div className="panel-section">
            <h3>Real-time Metrics</h3>
            <div className="metrics">
              <div className="metric">
                <div className="metric-label">Signal Strength</div>
                <div className="metric-bar">
                  <div className="bar-fill" style={{ width: `${realtimeData.signalStrength}%` }}></div>
                </div>
                <div className="metric-value">{realtimeData.signalStrength.toFixed(0)}%</div>
              </div>
              <div className="metric">
                <div className="metric-label">Execution Speed</div>
                <div className="metric-bar">
                  <div className="bar-fill" style={{ width: `${realtimeData.executionSpeed}%` }}></div>
                </div>
                <div className="metric-value">{realtimeData.executionSpeed.toFixed(0)}%</div>
              </div>
              <div className="metric">
                <div className="metric-label">Encryption Level</div>
                <div className="metric-bar">
                  <div className="bar-fill" style={{ width: `${realtimeData.encryptionLevel}%` }}></div>
                </div>
                <div className="metric-value">{realtimeData.encryptionLevel.toFixed(0)}%</div>
              </div>
            </div>
          </div>
        </div>

        <div className="data-panel">
          <div className="panel-header">
            <h2>Portfolio List</h2>
            <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>

          {!isConnected && (
            <div className="connection-prompt">
              <p>Connect wallet to create and decrypt portfolios</p>
            </div>
          )}

          <div className="portfolio-list">
            {portfolios.length === 0 ? (
              <div className="empty-state">
                <p>No portfolios found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                >
                  {!isConnected ? "Connect to Create" : "Create First Portfolio"}
                </button>
              </div>
            ) : portfolios.map((portfolio, index) => (
              <div 
                className={`portfolio-item ${selectedPortfolio?.id === portfolio.id ? "selected" : ""} ${portfolio.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedPortfolio(portfolio)}
              >
                <div className="portfolio-header">
                  <div className="portfolio-name">{portfolio.name}</div>
                  <div className={`portfolio-status ${portfolio.isVerified ? "verified" : "pending"}`}>
                    {portfolio.isVerified ? "Verified" : "Pending"}
                  </div>
                </div>
                <div className="portfolio-details">
                  <div className="detail">Performance: {portfolio.publicValue1}%</div>
                  <div className="detail">Created: {new Date(portfolio.timestamp * 1000).toLocaleDateString()}</div>
                  <div className="detail">Creator: {portfolio.creator.substring(0, 6)}...{portfolio.creator.substring(38)}</div>
                </div>
                {portfolio.isVerified && portfolio.decryptedValue > 0 && (
                  <div className="portfolio-decrypted">Decrypted Value: {portfolio.decryptedValue}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>New Portfolio</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Portfolio Name</label>
                <input 
                  type="text" 
                  value={newPortfolioData.name} 
                  onChange={(e) => setNewPortfolioData({...newPortfolioData, name: e.target.value})} 
                  placeholder="Enter name..."
                />
              </div>
              <div className="form-group">
                <label>Initial Value (Integer)</label>
                <input 
                  type="number" 
                  value={newPortfolioData.value} 
                  onChange={(e) => setNewPortfolioData({...newPortfolioData, value: e.target.value})} 
                  placeholder="Enter integer value..."
                />
                <div className="hint">Will be FHE encrypted</div>
              </div>
              <div className="form-group">
                <label>Description</label>
                <input 
                  type="text" 
                  value={newPortfolioData.description} 
                  onChange={(e) => setNewPortfolioData({...newPortfolioData, description: e.target.value})} 
                  placeholder="Enter description..."
                />
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createPortfolio} 
                disabled={creatingPortfolio || isEncrypting || !newPortfolioData.name || !newPortfolioData.value} 
                className="submit-btn"
              >
                {creatingPortfolio || isEncrypting ? "Encrypting..." : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedPortfolio && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Portfolio Details</h2>
              <button onClick={() => setSelectedPortfolio(null)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="detail-section">
                <h3>{selectedPortfolio.name}</h3>
                <div className="detail-row">
                  <span>Performance Score:</span>
                  <strong>{selectedPortfolio.publicValue1}%</strong>
                </div>
                <div className="detail-row">
                  <span>Created:</span>
                  <strong>{new Date(selectedPortfolio.timestamp * 1000).toLocaleString()}</strong>
                </div>
                <div className="detail-row">
                  <span>Creator:</span>
                  <strong>{selectedPortfolio.creator}</strong>
                </div>
                <div className="detail-row">
                  <span>Description:</span>
                  <strong>{selectedPortfolio.description}</strong>
                </div>
                <div className="detail-row">
                  <span>Encrypted Value:</span>
                  <strong>{selectedPortfolio.isVerified ? selectedPortfolio.decryptedValue : "FHE Encrypted"}</strong>
                </div>
              </div>
              
              <div className="action-section">
                {!isConnected ? (
                  <button className="action-btn disabled">Connect to Decrypt</button>
                ) : !isInitialized ? (
                  <button className="action-btn disabled">Initializing...</button>
                ) : (
                  <button 
                    className={`action-btn ${selectedPortfolio.isVerified ? "verified" : ""}`}
                    onClick={() => handleDecryptClick(selectedPortfolio.id)}
                    disabled={isDecrypting || fheIsDecrypting}
                  >
                    {isDecrypting || fheIsDecrypting ? "Decrypting..." : selectedPortfolio.isVerified ? "Verified" : "Decrypt"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="notification">
          <div className={`notification-content ${transactionStatus.status}`}>
            {transactionStatus.status === "pending" && <div className="spinner"></div>}
            {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
            {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            <div className="notification-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}

      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-modal">
            <div className="modal-header">
              <h2>Connect Wallet</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <p>Connect wallet to use FHE features</p>
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;