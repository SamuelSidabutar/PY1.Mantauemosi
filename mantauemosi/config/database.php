<?php
class Database {
    private $host = "127.0.0.1";
    private $port = 3306;
    private $db_name = "mantauemosi_db";
    private $username = "mantauemosi";
    private $password = "m42AOB+tf)4Zmr+3U4";
    public $conn;

    public function getConnection(): PDO {
        try {
            $this->conn = new PDO(
                "mysql:host=" . $this->host . ";port=" . $this->port . ";dbname=" . $this->db_name . ";charset=utf8mb4",
                $this->username,
                $this->password,
                [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                ]
            );
            return $this->conn;
        } catch(PDOException $e) {
            throw new RuntimeException(
                "Database connection failed ({$this->host}:{$this->port}/{$this->db_name}): " . $e->getMessage(),
                (int) $e->getCode(),
                $e
            );
        }
    }
}
?>
