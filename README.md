<div align="center">

# 🛡️ Secure API Gateway

### Secure, Scalable & Dockerized API Gateway for Modern Backend Systems

<p>

![Node.js](https://img.shields.io/badge/Node.js-22.x-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-Backend-000000?style=for-the-badge&logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-Cache-DC382D?style=for-the-badge&logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Containerized-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-Authentication-orange?style=for-the-badge)

</p>

**A production-inspired API Gateway that centralizes authentication, authorization, request routing, response caching, and security for backend services using Node.js, Express.js, PostgreSQL, Redis, and Docker.**

</div>

---
# 📖 Overview

Modern backend applications often consist of multiple independent services. Exposing each service directly to clients introduces several challenges, including duplicated authentication logic, inconsistent security policies, increased network complexity, and limited scalability.

This project implements a **production-inspired API Gateway** that serves as the single entry point for backend services. The gateway authenticates incoming requests, enforces authorization rules, applies rate limiting, caches frequently requested responses using Redis, logs request metadata, and securely proxies requests to downstream services.

The project follows a modular architecture designed to demonstrate real-world backend engineering concepts commonly used in production systems.


# 🎯 Why an API Gateway?

Without an API Gateway, every client communicates directly with individual backend services.

This leads to:

- Duplicate authentication logic across services
- Multiple public endpoints
- Inconsistent security policies
- Difficult request monitoring
- Increased client complexity

By introducing an API Gateway, these concerns are centralized into a single layer responsible for:

- JWT Authentication
- Role-Based Authorization (RBAC)
- Rate Limiting
- Reverse Proxy
- Response Caching
- Centralized Logging
- Request Routing

This architecture improves maintainability, scalability, and security while keeping backend services focused on business logic.
# 🏗️ System Architecture

```mermaid
flowchart TD

Client["Client"]

Gateway["Secure API Gateway"]

JWT["JWT Authentication"]

RBAC["RBAC Authorization"]

Rate["Rate Limiter"]

Cache["Redis Response Cache"]

Proxy["Reverse Proxy"]

User["User Service"]

DB[("PostgreSQL")]

Response["HTTP Response"]

Client --> Gateway

Gateway --> JWT

JWT --> RBAC

RBAC --> Rate

Rate --> Cache

Cache -- Cache Hit --> Response

Cache -- Cache Miss --> Proxy

Proxy --> User

User --> DB

DB --> Cache

Cache --> Response
```

# ✨ Core Capabilities

The API Gateway is designed around four key engineering principles: **Security**, **Performance**, **Infrastructure**, and **Scalability**.

---

## 🔐 Security

- **JWT Authentication** for stateless user authentication.
- **Refresh Token Rotation** using Redis for secure session management.
- **Role-Based Access Control (RBAC)** to restrict access based on user roles.
- **Helmet** middleware for secure HTTP headers.
- **CORS** configuration to control cross-origin requests.
- **Password Hashing** using bcrypt before database storage.
- **API Rate Limiting** to mitigate abuse and brute-force attacks.

---

## ⚡ Performance

- **Redis Response Caching** reduces repeated database queries for frequently accessed GET endpoints.
- **Reverse Proxy** forwards requests efficiently to downstream services.
- **Connection Pooling** for PostgreSQL improves database performance.
- **Optimized Middleware Pipeline** minimizes request-processing overhead.

---

## 🏗 Infrastructure

- **Dockerized Deployment** for consistent environments across development and production.
- **Docker Compose** orchestrates the API Gateway, User Service, PostgreSQL, and Redis.
- **Modular Project Structure** separates controllers, services, repositories, middleware, and configuration.
- **Centralized Request Logging** captures request metadata for monitoring and debugging.

---

## 📈 Scalability

The project is structured so that additional backend services can be integrated with minimal changes.

Examples include:

- Product Service
- Order Service
- Payment Service
- Notification Service

The API Gateway remains the single entry point while backend services evolve independently.

# 🛠 Technology Stack

| Category | Technologies |
|-----------|--------------|
| **Backend** | Node.js, Express.js |
| **Database** | PostgreSQL |
| **Caching** | Redis |
| **Authentication** | JWT, Refresh Tokens |
| **Authorization** | RBAC |
| **Containerization** | Docker, Docker Compose |
| **Reverse Proxy** | http-proxy-middleware |
| **Logging** | Morgan, Custom Logger |
| **Security** | Helmet, CORS, bcrypt |
| **Version Control** | Git, GitHub |


# 🧠 Engineering Decisions

The following design decisions were made while building the project.

| Decision | Reason |
|----------|--------|
| **API Gateway Pattern** | Centralizes authentication, routing, logging, and security. |
| **Redis for Response Caching** | Reduces response latency and minimizes repeated database queries. |
| **Redis for Refresh Tokens** | Enables fast token validation and easy token revocation. |
| **JWT Authentication** | Provides stateless authentication suitable for distributed systems. |
| **RBAC** | Restricts access based on user roles without duplicating authorization logic. |
| **Docker Compose** | Simplifies local deployment by orchestrating multiple services. |
| **PostgreSQL** | Reliable relational database for persistent user data. |
| **Modular Architecture** | Improves maintainability, readability, and scalability. |


# 🔄 End-to-End Request Lifecycle

The following diagram illustrates how an incoming request is processed by the API Gateway before reaching the backend service.

```mermaid
flowchart TD

A[Client Request] --> B[API Gateway]

B --> C[JWT Authentication]

C -->|Invalid Token| X[401 Unauthorized]

C -->|Valid Token| D[RBAC Authorization]

D -->|Access Denied| Y[403 Forbidden]

D -->|Authorized| E[Rate Limiter]

E -->|Limit Exceeded| Z[429 Too Many Requests]

E -->|Allowed| F{Redis Cache}

F -->|Cache Hit| G[Return Cached Response]

F -->|Cache Miss| H[Reverse Proxy]

H --> I[User Service]

I --> J[(PostgreSQL)]

J --> K[Generate Response]

K --> L[Store Response in Redis]

L --> M[Return Response to Client]
```

---

## Request Processing

Every incoming request passes through multiple stages before reaching the backend service.

### 1. Authentication

The gateway validates the JWT access token. Requests with invalid or expired tokens are rejected immediately.

### 2. Authorization

Authenticated users are authorized using Role-Based Access Control (RBAC). Access is granted only if the user has the required role.

### 3. Rate Limiting

Before forwarding the request, the gateway checks whether the client has exceeded the configured request limit to prevent abuse.

### 4. Response Caching

For cacheable GET endpoints, Redis is queried first.

- Cache Hit → Response returned immediately.
- Cache Miss → Request forwarded to the backend service.

### 5. Reverse Proxy

If no cached response exists, the gateway forwards the request to the appropriate downstream service using `http-proxy-middleware`.

### 6. Database Interaction

The User Service communicates with PostgreSQL and generates the requested response.

### 7. Cache Update

Successful GET responses are stored in Redis with a configurable TTL to improve future response times.

### 8. Response Delivery

The gateway returns the response to the client while logging request metadata for monitoring and debugging.


# 📂 Repository Structure

```text
secure-api-gateway
│
├── Secure_Api_GateWays
│   │
│   ├── src
│   │   ├── config          # Environment & service configuration
│   │   ├── controllers     # Request handlers
│   │   ├── middlewares     # Authentication, RBAC, logging, rate limiting
│   │   ├── proxy           # Reverse proxy configuration
│   │   ├── repositories    # Database access layer
│   │   ├── routes          # API route definitions
│   │   ├── services        # Business logic
│   │   ├── utils           # Shared utilities
│   │   ├── validations     # Request validation
│   │   ├── app.js
│   │   └── server.js
│   │
│   ├── sql
│   │   └── schema.sql
│   │
│   ├── Dockerfile
│   └── package.json
│
├── User_Service
│   ├── routes
│   ├── Dockerfile
│   └── server.js
│
├── docker-compose.yml
├── README.md
└── .env.example
```
