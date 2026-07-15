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
