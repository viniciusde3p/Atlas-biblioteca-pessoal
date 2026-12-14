IF DB_ID(N'Literaverse') IS NOT NULL
BEGIN
    DECLARE @BdAtlasBackup NVARCHAR(400) =
        N'C:\Users\Vinícius\Desktop\Atlas-biblioteca-virtual\backups\BdAtlas-before-rename.bak';

    BACKUP DATABASE [Literaverse]
    TO DISK = @BdAtlasBackup
    WITH INIT, FORMAT, CHECKSUM, STATS = 5;

    ALTER DATABASE [Literaverse] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    ALTER DATABASE [Literaverse] MODIFY NAME = [BdAtlas];
    ALTER DATABASE [BdAtlas] SET MULTI_USER;
END
ELSE IF DB_ID(N'BdAtlas') IS NULL
BEGIN
    THROW 50001, N'A base Literaverse não foi encontrada e BdAtlas também não existe. Nenhum banco novo foi criado.', 1;
END
GO
USE [BdAtlas];
GO

CREATE TABLE Genero(
    id_genero INT PRIMARY KEY IDENTITY(1,1),
    nome_genero VARCHAR(50) NOT NULL,
    descricao_genero VARCHAR(500) NULL
);

CREATE TABLE Obra(
    id_obra INT PRIMARY KEY NOT NULL,
    nome_obra VARCHAR(255) NOT NULL,
    descricao_obra VARCHAR(MAX) NULL,
    sinopse VARCHAR(MAX) NULL,
    faixa_etaria INT DEFAULT 0,
    capa_url VARCHAR(MAX) NULL,
    pdf_url VARCHAR(MAX) NULL,
    genero VARCHAR(100) NULL
);

CREATE TABLE Leitor(
    id_leitor VARCHAR(50) PRIMARY KEY NOT NULL,
    nome_leitor VARCHAR(100) NOT NULL,
    usuario_leitor VARCHAR(50) UNIQUE NOT NULL,
    email_leitor VARCHAR(100) UNIQUE NOT NULL,
    senha_leitor VARCHAR(255) NOT NULL,
    data_nascimento DATE NULL,
    data_cadastro DATETIME DEFAULT GETDATE(),
    foto_perfil VARCHAR(500) NULL
);

CREATE TABLE Autor(
    id_autor INT PRIMARY KEY IDENTITY(1,1),
    nome_autor VARCHAR(100) NOT NULL,
    email_autor VARCHAR(100) NULL,
    senha_autor VARCHAR(255) NULL,
    ano_nascimento INT NULL,
    ano_falecimento INT NULL
);

CREATE TABLE Rascunho(
    id_rascunho INT PRIMARY KEY IDENTITY(1,1),
    nome_rascunho VARCHAR(100) NOT NULL,
    descricao_rascunho VARCHAR(MAX) NULL,
    id_autor INT NOT NULL,
    id_obra INT NULL,
    FOREIGN KEY (id_autor) REFERENCES Autor(id_autor),
    FOREIGN KEY (id_obra) REFERENCES Obra(id_obra)
);

CREATE TABLE Ler(
    id_leitor VARCHAR(50) NOT NULL,
    id_obra INT NOT NULL,
    data_leitura DATETIME DEFAULT GETDATE(),
    status_leitura VARCHAR(20) DEFAULT 'Nao iniciado',
    notas VARCHAR(MAX) NULL,
    curtida BIT DEFAULT 0,
    PRIMARY KEY(id_leitor, id_obra),
    FOREIGN KEY (id_leitor) REFERENCES Leitor(id_leitor),
    FOREIGN KEY (id_obra) REFERENCES Obra(id_obra)
);

CREATE TABLE Obra_genero(
    id_obra INT NOT NULL,
    id_genero INT NOT NULL,
    PRIMARY KEY(id_obra, id_genero),
    FOREIGN KEY (id_obra) REFERENCES Obra(id_obra),
    FOREIGN KEY (id_genero) REFERENCES Genero(id_genero)
);

CREATE TABLE Escrever(
    id_obra INT NOT NULL,
    id_autor INT NOT NULL,
    PRIMARY KEY(id_obra, id_autor),
    FOREIGN KEY (id_obra) REFERENCES Obra(id_obra),
    FOREIGN KEY (id_autor) REFERENCES Autor(id_autor)
);

ALTER TABLE Obra ADD id_leitor VARCHAR(50) NULL;
ALTER TABLE Obra ADD CONSTRAINT FK_Obra_Leitor FOREIGN KEY (id_leitor) REFERENCES Leitor(id_leitor);
