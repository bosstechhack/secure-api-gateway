<div align="center">

# 🛡️ Secure API Gateway

### Production-Inspired API Gateway for Secure Microservice Communication

<p align="center">

![Node.js](https://img.shields.io/badge/Node.js-22-green?style=for-the-badge&logo=node.js)
![Express](https://img.shields.io/badge/Express.js-Backend-black?style=for-the-badge&logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-blue?style=for-the-badge&logo=postgresql)
![Redis](https://img.shields.io/badge/Redis-Cache-red?style=for-the-badge&logo=redis)
![Docker](https://img.shields.io/badge/Docker-Containerization-blue?style=for-the-badge&logo=docker)

</p>

<p align="center">

Production-inspired Secure API Gateway implementing JWT Authentication,
Role-Based Access Control (RBAC), Reverse Proxy, Redis Response Caching,
Rate Limiting, Request Logging and Dockerized Multi-Service Deployment.

</p>

</div>

---

# 📌 Overview

Modern backend systems rarely expose individual services directly to clients.

Instead, requests pass through an **API Gateway**, which acts as the single entry point responsible for authentication, authorization, request routing, caching, logging, and security.

This project demonstrates how a production-inspired API Gateway can securely communicate with backend services while improving scalability, performance, and maintainability.

---

# 🚀 Key Features

- 🔐 JWT Authentication
- 🔄 Refresh Token Authentication
- 👤 Role-Based Access Control (RBAC)
- 🚦 API Rate Limiting
- ⚡ Redis Response Caching
- 🔁 Reverse Proxy using Express
- 📝 Centralized Request Logging
- 🐳 Docker & Docker Compose Support
- 🗄 PostgreSQL Integration
- ⚙ Modular Backend Architecture
- 🌐 RESTful API Design

---

# 🏗 System Architecture

```text
                        Client
                           │
                           ▼
                 Secure API Gateway
        ┌──────────┬───────────┬──────────┐
        │          │           │          │
        ▼          ▼           ▼          ▼
 JWT Auth     Rate Limit    Logging    Caching
        │                      │
        └──────────┬───────────┘
                   ▼
              Reverse Proxy
                   │
         ┌─────────┴─────────┐
         ▼                   ▼
   User Service      Future Microservices
         │
         ▼
    PostgreSQL

Redis
```

---

# 🔄 Request Flow

```text
Client Request
      │
      ▼
API Gateway
      │
      ├── Authenticate JWT
      ├── Authorize Role
      ├── Apply Rate Limiter
      ├── Check Redis Cache
      │
      ├── Cache Hit
      │      │
      │      ▼
      │   Return Response
      │
      └── Cache Miss
             │
             ▼
      Reverse Proxy
             │
             ▼
      User Service
             │
             ▼
      PostgreSQL
             │
             ▼
Gateway caches response
             │
             ▼
Return Response
```

---

# 🛠 Tech Stack

| Category | Technologies |
|-----------|--------------|
| Backend | Node.js, Express.js |
| Database | PostgreSQL |
| Cache | Redis |
| Authentication | JWT, Refresh Tokens |
| Authorization | RBAC |
| Proxy | http-proxy-middleware |
| Containerization | Docker, Docker Compose |
| Logging | Morgan + Custom Logger |
| Security | Helmet, CORS |

---

# 📂 Project Structure

```text
secure-api-gateway
│
├── Secure_Api_GateWays
│   ├── src
│   │   ├── config
│   │   ├── controllers
│   │   ├── middlewares
│   │   ├── proxy
│   │   ├── repositories
│   │   ├── routes
│   │   ├── services
│   │   ├── utils
│   │   └── server.js
│   │
│   ├── sql
│   ├── tests
│   └── Dockerfile
│
├── User_Service
│   ├── routes
│   ├── server.js
│   └── Dockerfile
│
├── docker-compose.yml
└── README.md
```

---

# ⭐ Highlights

This project demonstrates several backend engineering concepts commonly used in production systems:

- API Gateway Pattern
- Reverse Proxy
- Stateless JWT Authentication
- Refresh Token Management
- Role-Based Authorization
- Redis Response Caching
- Distributed Service Communication
- Dockerized Multi-Service Deployment
- Modular Backend Architecture
- Secure REST API Design

---

# ⚙️ Getting Started

## Prerequisites

Make sure the following tools are installed on your system:

- Node.js (v22 or later)
- Docker
- Docker Compose
- Git

---

# 📦 Installation

## Clone Repository

```bash
git clone https://github.com/bosstechhack/secure-api-gateway.git
cd secure-api-gateway
```

---

## Configure Environment Variables

Create a `.env` file inside `Secure_Api_GateWays`.

Example:

```env
PORT=5000

DATABASE_URL=postgres://postgres:PASSWORD@postgres:5432/postgres

REDIS_URL=redis://redis:6379

JWT_SECRET=your_jwt_secret

JWT_REFRESH_SECRET=your_refresh_secret

JWT_EXPIRES_IN=15m

JWT_REFRESH_EXPIRES_IN=7d

CLIENT_ORIGIN=http://localhost:3000
```

---

# 🐳 Run Using Docker

Start every service with a single command.

```bash
docker compose up --build
```

Containers started:

- API Gateway
- User Service
- PostgreSQL
- Redis

---

Stop containers:

```bash
docker compose down
```

---

# 🔐 Authentication Flow

```text
Client
   │
   ▼
Login Request
   │
   ▼
API Gateway
   │
   ├── Validate Credentials
   │
   ├── Generate Access Token
   │
   ├── Generate Refresh Token
   │
   ├── Store Refresh Token in Redis
   │
   ▼
Return Tokens
```

---

# 🔄 Refresh Token Flow

```text
Access Token Expired
         │
         ▼
Refresh Endpoint
         │
         ▼
Redis Validation
         │
         ▼
Generate New Access Token
         │
         ▼
Return New Token
```

---

# ⚡ Response Caching

```text
Incoming GET Request
          │
          ▼
Redis Cache
     │
 ┌───┴────┐
 │        │
 ▼        ▼
Hit      Miss
 │         │
 ▼         ▼
Return   User Service
Cached      │
Response    ▼
         PostgreSQL
             │
             ▼
      Store in Redis
             │
             ▼
       Return Response
```

---

# 🔁 Reverse Proxy Flow

```text
Client
   │
   ▼
API Gateway
   │
   ▼
Reverse Proxy
   │
   ▼
User Service
   │
   ▼
PostgreSQL
```

---

# 📡 API Endpoints

## Authentication

| Method | Endpoint | Description |
|---------|----------|-------------|
| POST | `/api/v1/auth/register` | Register User |
| POST | `/api/v1/auth/login` | Login |
| POST | `/api/v1/auth/refresh` | Refresh Access Token |
| POST | `/api/v1/auth/logout` | Logout |
| GET | `/api/v1/auth/me` | Current User |

---

## Gateway

| Method | Endpoint | Description |
|---------|----------|-------------|
| GET | `/health` | Health Check |
| GET | `/api/users` | Reverse Proxy to User Service |

---

# 🧪 Testing

The project has been tested for:

- JWT Authentication
- Protected Routes
- Refresh Tokens
- Role-Based Authorization
- Reverse Proxy
- Redis Response Caching
- Dockerized Deployment
- PostgreSQL Connectivity
- Redis Connectivity

---

# 📊 Logging

Every request is logged with:

- Request ID
- Method
- URL
- Status Code
- Response Time
- Client IP

Example:

```text
[Request-ID]
GET /api/users
200 OK
25 ms
IP ::1
```

---

# 🔒 Security Features

- JWT Authentication
- Refresh Token Management
- Role-Based Access Control
- Helmet Security Headers
- CORS Protection
- Password Hashing
- Rate Limiting
- Redis-backed Session Validation

---

# 📸 Project Demonstration

## API Gateway

<img src="docs/gateway.png" width="900"/>

---

## Authentication

<img src="docs/login.png" width="900"/>

---

## Docker Containers

<img src="docs/docker.png" width="900"/>

---

## Redis Cache

<img src="docs/redis.png" width="900"/>

---

# 📈 Future Enhancements

- API Documentation using Swagger/OpenAPI
- Prometheus & Grafana Monitoring
- Kubernetes Deployment
- Distributed Service Discovery
- CI/CD Pipeline with GitHub Actions
- HTTPS & SSL Termination
- Distributed Tracing
- Multiple Backend Microservices

---

# 🎯 Learning Outcomes

This project helped me understand production backend concepts including:

- API Gateway Pattern
- Reverse Proxy Architecture
- JWT Authentication
- Refresh Token Rotation
- Redis Caching
- Docker Networking
- PostgreSQL Integration
- Role-Based Access Control
- Rate Limiting
- Secure REST API Design
- Modular Backend Architecture

---

# 💡 Why API Gateway?

Instead of exposing every backend service directly to clients, an API Gateway provides a centralized entry point responsible for:

- Authentication
- Authorization
- Request Routing
- Caching
- Logging
- Rate Limiting
- Security

This simplifies client communication while improving scalability, maintainability, and security.

---



# 📜 License

This project is licensed under the MIT License.

---

# 👨‍💻 Author

**Ashish Ranjan**

B.Tech Computer Science Engineering

IIIT Kottayam

GitHub: https://github.com/bosstechhack

LinkedIn: https://www.linkedin.com/in/ashish-ranjan-5556922a1

---

# ⭐ If you found this project useful, consider giving it a star.
