// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// We use OpenZeppelin's AccessControl library to handle roles.
// This library gives us a tested way to assign roles to wallet addresses and to
// check those roles before someone is allowed to do something.
// We only use it for the role bookkeeping.
// All of the supply chain logic below is written by us.
import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title PharmaProvenance
 * @notice This contract tracks a medicine batch from the manufacturer all the way
 *         to the patient. It records every handoff, lets a regulator certify a batch,
 *         flags a batch if it ever goes outside the safe temperature range during
 *         shipping, and stores the fingerprint (hash) of each batch's lab certificate.
 *         The real certificate file is kept off-chain in IPFS, and only its hash is
 *         stored here so we can later check the file was not changed.
 */
contract PharmaProvenance is AccessControl {

    // ------------------------------------------------------------------
    // Roles
    // ------------------------------------------------------------------
    // These are the roles a wallet can have. A wallet needs the right role before it
    // is allowed to call certain functions. The patient or public does not need a
    // role, because reading the data is open to everyone.
    bytes32 public constant MANUFACTURER_ROLE = keccak256("MANUFACTURER_ROLE");
    bytes32 public constant DISTRIBUTOR_ROLE  = keccak256("DISTRIBUTOR_ROLE");
    bytes32 public constant PHARMACY_ROLE     = keccak256("PHARMACY_ROLE");
    bytes32 public constant REGULATOR_ROLE    = keccak256("REGULATOR_ROLE");

    // ------------------------------------------------------------------
    // Types
    // ------------------------------------------------------------------
    // The stages a batch moves through, in order.
    enum Status { Created, Shipped, Received, Dispensed }

    // All the info we keep on-chain for one batch. The actual certificate file is not
    // stored here. Only its hash is, so that later we can check if the off-chain file
    // was modified.
    struct Batch {
        uint256 id;
        string  drugName;
        address currentOwner;
        Status  status;
        bool    certified;         // becomes true after a regulator certifies it
        bool    coldChainBreached; // becomes true if it ever leaves the safe temperature range
        string  certificateHash;   // the IPFS hash of the lab certificate
        bool    exists;            // lets us check that a batch is real
    }

    // ------------------------------------------------------------------
    // Storage
    // ------------------------------------------------------------------
    // Look up a batch by its ID.
    mapping(uint256 => Batch) private batches;

    // Keep the list of everyone who has owned a batch, in order, so we can show the
    // full custody history later.
    mapping(uint256 => address[]) private ownershipHistory;

    // Keep the list of all batch IDs so the frontend can list every batch.
    uint256[] private allBatchIds;

    // The safe temperature range for the medicine, in Celsius. If a reading falls
    // outside this range, we flag the batch. We use 2 to 8 degrees because that is a
    // common range for vaccines and similar medicines.
    int256 public constant MIN_TEMP_C = 2;
    int256 public constant MAX_TEMP_C = 8;

    // ------------------------------------------------------------------
    // Events
    // ------------------------------------------------------------------
    // Events are permanent log entries. The frontend reads these to rebuild a batch's
    // history, and once they are written they cannot be changed.
    event BatchRegistered(uint256 indexed id, string drugName, address indexed manufacturer);
    event CustodyTransferred(uint256 indexed id, address indexed from, address indexed to);
    event StatusUpdated(uint256 indexed id, Status newStatus);
    event BatchCertified(uint256 indexed id, address indexed regulator);
    event ColdChainBreached(uint256 indexed id, int256 temperature);

    // ------------------------------------------------------------------
    // Setup
    // ------------------------------------------------------------------
    // Whoever deploys the contract becomes the admin. The admin is the only one who
    // can hand out roles, for example making one wallet a Manufacturer and another a
    // Distributor.
    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    // ------------------------------------------------------------------
    // Modifiers
    // ------------------------------------------------------------------
    // Checks that a batch actually exists before we try to do anything with it.
    modifier batchExists(uint256 id) {
        require(batches[id].exists, "Batch does not exist");
        _;
    }

    // Checks that the caller is the current owner of the batch.
    modifier onlyCurrentOwner(uint256 id) {
        require(batches[id].currentOwner == msg.sender, "Caller is not the current owner");
        _;
    }

    // ------------------------------------------------------------------
    // Role setup helpers
    // ------------------------------------------------------------------
    // Small helpers so the admin can give out roles easily. Under the hood they use
    // OpenZeppelin's _grantRole. Only the admin can call them. Without these you would
    // have to pass a long role hash to grantRole by hand, so these just make role
    // assignment simpler, for example during setup or a demo.
    function addManufacturer(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _grantRole(MANUFACTURER_ROLE, account);
    }

    function addDistributor(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _grantRole(DISTRIBUTOR_ROLE, account);
    }

    function addPharmacy(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _grantRole(PHARMACY_ROLE, account);
    }

    function addRegulator(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _grantRole(REGULATOR_ROLE, account);
    }

    // ------------------------------------------------------------------
    // Core functions
    // ------------------------------------------------------------------

    /**
     * @notice Register a brand new batch. Only a Manufacturer can do this. This is the
     *         start of the batch's record.
     * @param id a unique, non-zero number for this batch
     * @param drugName the name of the medicine (cannot be empty)
     * @param certificateHash the IPFS hash of the lab certificate file (cannot be empty)
     */
    function registerBatch(uint256 id, string calldata drugName, string calldata certificateHash)
        external
        onlyRole(MANUFACTURER_ROLE)
    {
        // Input validation.
        require(id != 0, "Batch ID cannot be zero");
        require(!batches[id].exists, "Batch ID already used");
        require(bytes(drugName).length > 0, "Drug name cannot be empty");
        require(bytes(certificateHash).length > 0, "Certificate hash cannot be empty");

        // Create the batch record and set the manufacturer as the first owner.
        batches[id] = Batch({
            id: id,
            drugName: drugName,
            currentOwner: msg.sender,
            status: Status.Created,
            certified: false,
            coldChainBreached: false,
            certificateHash: certificateHash,
            exists: true
        });

        // Record the manufacturer as the first entry in the ownership history.
        ownershipHistory[id].push(msg.sender);
        allBatchIds.push(id);

        emit BatchRegistered(id, drugName, msg.sender);
    }

    /**
     * @notice Hand the batch over to the next party, for example from the distributor
     *         to the pharmacy. Only the current owner can do this.
     * @param id the batch to transfer
     * @param newOwner the wallet that will take custody next
     */
    function transferCustody(uint256 id, address newOwner)
        external
        batchExists(id)
        onlyCurrentOwner(id)
    {
        require(newOwner != address(0), "New owner cannot be the zero address");
        require(newOwner != msg.sender, "New owner must be different from current owner");

        address previousOwner = batches[id].currentOwner;
        batches[id].currentOwner = newOwner;
        ownershipHistory[id].push(newOwner);

        emit CustodyTransferred(id, previousOwner, newOwner);
    }

    /**
     * @notice Update the stage the batch is in, for example from Created to Shipped.
     *         Only the current owner can update it, and a batch can only move forward
     *         through the stages, never backward.
     * @param id the batch to update
     * @param newStatus the new stage
     */
    function updateStatus(uint256 id, Status newStatus)
        external
        batchExists(id)
        onlyCurrentOwner(id)
    {
        require(uint8(newStatus) > uint8(batches[id].status), "Status can only move forward");

        batches[id].status = newStatus;
        emit StatusUpdated(id, newStatus);
    }

    /**
     * @notice A regulator certifies that the batch passed its quality check. The
     *         regulator never owns the batch, they only vouch for it.
     * @param id the batch to certify
     */
    function certifyBatch(uint256 id)
        external
        onlyRole(REGULATOR_ROLE)
        batchExists(id)
    {
        require(!batches[id].certified, "Batch is already certified");

        batches[id].certified = true;
        emit BatchCertified(id, msg.sender);
    }

    /**
     * @notice Record a temperature reading for a batch while it is shipping. In our
     *         project this is called by the simulated oracle script, which runs from
     *         the current owner's wallet. If the reading is outside the safe range, we
     *         flag the batch for good so the problem can never be hidden later.
     * @param id the batch the reading is for
     * @param temperatureCelsius the temperature reading in Celsius
     */
    function recordTemperature(uint256 id, int256 temperatureCelsius)
        external
        batchExists(id)
        onlyCurrentOwner(id)
    {
        // If it is too warm or too cold, flag it and announce the breach.
        if (temperatureCelsius > MAX_TEMP_C || temperatureCelsius < MIN_TEMP_C) {
            batches[id].coldChainBreached = true;
            emit ColdChainBreached(id, temperatureCelsius);
        }
    }

    // ------------------------------------------------------------------
    // Read functions
    // ------------------------------------------------------------------
    // These just let anyone read the data. They do not change anything, so they are
    // free to call and open to the public (our Patient/Public role).

    /**
     * @notice Get all the stored details for one batch.
     */
    function getBatch(uint256 id)
        external
        view
        batchExists(id)
        returns (Batch memory)
    {
        return batches[id];
    }

    /**
     * @notice Get the full list of owners for a batch, in order, so the frontend can
     *         show the whole custody history.
     */
    function getHistory(uint256 id)
        external
        view
        batchExists(id)
        returns (address[] memory)
    {
        return ownershipHistory[id];
    }

    /**
     * @notice Get the IDs of every batch that has been registered, so the frontend can
     *         list them.
     */
    function getAllBatchIds()
        external
        view
        returns (uint256[] memory)
    {
        return allBatchIds;
    }

    /**
     * @notice Return the role of an account as a readable string. The frontend uses
     *         this after a wallet connects, to decide which actions to show. Returns
     *         "None" if the account has no supply chain role.
     * @param account the wallet address to look up
     */
    function getRoleOf(address account)
        external
        view
        returns (string memory)
    {
        if (hasRole(DEFAULT_ADMIN_ROLE, account)) return "Admin";
        if (hasRole(MANUFACTURER_ROLE, account))  return "Manufacturer";
        if (hasRole(DISTRIBUTOR_ROLE, account))   return "Distributor";
        if (hasRole(PHARMACY_ROLE, account))      return "Pharmacy";
        if (hasRole(REGULATOR_ROLE, account))     return "Regulator";
        return "None";
    }
}
