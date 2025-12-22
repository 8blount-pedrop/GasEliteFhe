pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract GasEliteFhe is ZamaEthereumConfig {
    
    struct GasData {
        string chainId;                 
        euint32 encryptedGasPrice;      
        uint256 publicBridgeFee;        
        uint256 publicTransactionFee;   
        string description;             
        address creator;               
        uint256 timestamp;             
        uint32 decryptedGasPrice;      
        bool isVerified;               
    }
    
    mapping(string => GasData) public gasData;
    string[] public gasDataIds;
    
    event GasDataCreated(string indexed dataId, address indexed creator);
    event DecryptionVerified(string indexed dataId, uint32 decryptedValue);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createGasData(
        string calldata dataId,
        string calldata chainId,
        externalEuint32 encryptedGasPrice,
        bytes calldata inputProof,
        uint256 publicBridgeFee,
        uint256 publicTransactionFee,
        string calldata description
    ) external {
        require(bytes(gasData[dataId].chainId).length == 0, "Gas data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedGasPrice, inputProof)), "Invalid encrypted input");
        
        gasData[dataId] = GasData({
            chainId: chainId,
            encryptedGasPrice: FHE.fromExternal(encryptedGasPrice, inputProof),
            publicBridgeFee: publicBridgeFee,
            publicTransactionFee: publicTransactionFee,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedGasPrice: 0,
            isVerified: false
        });
        
        FHE.allowThis(gasData[dataId].encryptedGasPrice);
        FHE.makePubliclyDecryptable(gasData[dataId].encryptedGasPrice);
        
        gasDataIds.push(dataId);
        emit GasDataCreated(dataId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata dataId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(gasData[dataId].chainId).length > 0, "Gas data does not exist");
        require(!gasData[dataId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(gasData[dataId].encryptedGasPrice);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        gasData[dataId].decryptedGasPrice = decodedValue;
        gasData[dataId].isVerified = true;
        
        emit DecryptionVerified(dataId, decodedValue);
    }
    
    function getEncryptedGasPrice(string calldata dataId) external view returns (euint32) {
        require(bytes(gasData[dataId].chainId).length > 0, "Gas data does not exist");
        return gasData[dataId].encryptedGasPrice;
    }
    
    function getGasData(string calldata dataId) external view returns (
        string memory chainId,
        uint256 publicBridgeFee,
        uint256 publicTransactionFee,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedGasPrice
    ) {
        require(bytes(gasData[dataId].chainId).length > 0, "Gas data does not exist");
        GasData storage data = gasData[dataId];
        
        return (
            data.chainId,
            data.publicBridgeFee,
            data.publicTransactionFee,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedGasPrice
        );
    }
    
    function getAllGasDataIds() external view returns (string[] memory) {
        return gasDataIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}