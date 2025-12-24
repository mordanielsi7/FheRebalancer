pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract FheRebalancer is ZamaEthereumConfig {
    
    struct PortfolioData {
        string portfolioId;             
        euint32 encryptedTargetRatio;   
        uint256 publicCurrentRatio;     
        address creator;                
        uint256 timestamp;              
        uint32 decryptedTargetRatio;    
        bool isRebalanced;              
    }
    
    mapping(string => PortfolioData) public portfolioData;
    string[] public portfolioIds;
    
    event PortfolioCreated(string indexed portfolioId, address indexed creator);
    event RebalanceExecuted(string indexed portfolioId, uint32 decryptedTargetRatio);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createPortfolio(
        string calldata portfolioId,
        externalEuint32 encryptedTargetRatio,
        bytes calldata inputProof,
        uint256 publicCurrentRatio
    ) external {
        require(bytes(portfolioData[portfolioId].portfolioId).length == 0, "Portfolio already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedTargetRatio, inputProof)), "Invalid encrypted input");
        
        portfolioData[portfolioId] = PortfolioData({
            portfolioId: portfolioId,
            encryptedTargetRatio: FHE.fromExternal(encryptedTargetRatio, inputProof),
            publicCurrentRatio: publicCurrentRatio,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedTargetRatio: 0,
            isRebalanced: false
        });
        
        FHE.allowThis(portfolioData[portfolioId].encryptedTargetRatio);
        FHE.makePubliclyDecryptable(portfolioData[portfolioId].encryptedTargetRatio);
        
        portfolioIds.push(portfolioId);
        emit PortfolioCreated(portfolioId, msg.sender);
    }
    
    function executeRebalance(
        string calldata portfolioId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(portfolioData[portfolioId].portfolioId).length > 0, "Portfolio does not exist");
        require(!portfolioData[portfolioId].isRebalanced, "Portfolio already rebalanced");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(portfolioData[portfolioId].encryptedTargetRatio);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        portfolioData[portfolioId].decryptedTargetRatio = decodedValue;
        portfolioData[portfolioId].isRebalanced = true;
        
        emit RebalanceExecuted(portfolioId, decodedValue);
    }
    
    function getEncryptedTargetRatio(string calldata portfolioId) external view returns (euint32) {
        require(bytes(portfolioData[portfolioId].portfolioId).length > 0, "Portfolio does not exist");
        return portfolioData[portfolioId].encryptedTargetRatio;
    }
    
    function getPortfolioData(string calldata portfolioId) external view returns (
        string memory portfolioId_,
        uint256 publicCurrentRatio,
        address creator,
        uint256 timestamp,
        bool isRebalanced,
        uint32 decryptedTargetRatio
    ) {
        require(bytes(portfolioData[portfolioId].portfolioId).length > 0, "Portfolio does not exist");
        PortfolioData storage data = portfolioData[portfolioId];
        
        return (
            data.portfolioId,
            data.publicCurrentRatio,
            data.creator,
            data.timestamp,
            data.isRebalanced,
            data.decryptedTargetRatio
        );
    }
    
    function getAllPortfolioIds() external view returns (string[] memory) {
        return portfolioIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}